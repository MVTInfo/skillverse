import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as vscode from "vscode";
import { compilarFolhas } from "./folhas";
import { GitAusente, lerGit, procurarAutores, type Autor } from "./fonteGit";
import { montarPagina } from "./pagina";
import { montarDados, type DadosDoMapa } from "./regras";

const PASTAS = "skillverse.pastas";
const AUTORES = "skillverse.autores";

let painel: vscode.WebviewPanel | undefined;
let ocupado = false;

/** O VS Code chama esta função na primeira vez que um comando da extensão é usado. */
export function activate(contexto: vscode.ExtensionContext) {
  contexto.subscriptions.push(
    vscode.commands.registerCommand("skillverse.abrirMapa", () => umPorVez(() => abrirMapa(contexto))),
    vscode.commands.registerCommand("skillverse.escolherPastas", () => umPorVez(() => escolherPastas(contexto)))
  );
}

/** Evita duas leituras ao mesmo tempo se o comando for chamado duas vezes. */
async function umPorVez(tarefa: () => Promise<void>) {
  if (ocupado) return;
  ocupado = true;
  try {
    await tarefa();
  } finally {
    ocupado = false;
  }
}

async function abrirMapa(contexto: vscode.ExtensionContext) {
  if (painel) {
    painel.reveal();
    return;
  }
  const pastas = contexto.globalState.get<string[]>(PASTAS);
  if (pastas?.length) await lerEMostrar(contexto, pastas, contexto.globalState.get<string[]>(AUTORES));
  else await escolherPastas(contexto);
}

/** Pede o consentimento, depois as pastas, depois quem é você. Nada é lido antes dos dois primeiros. */
async function escolherPastas(contexto: vscode.ExtensionContext) {
  const ESCOLHER = "Escolher pastas";
  const SO_UNIVERSO = "Só ver o universo";
  const resposta = await vscode.window.showInformationMessage(
    "O SkillVerse pode ler os seus commits?",
    {
      modal: true,
      detail:
        "Você escolhe as pastas onde estão os seus projetos. Nos repositórios Git dentro delas, a extensão lê os seus commits: " +
        "datas, mensagens e nomes dos arquivos alterados. Lê também os arquivos que declaram dependências, como o package.json.\n\n" +
        "Para saber quais commits são seus, ela lista os autores e pergunta qual deles é você.\n\n" +
        "O resto do seu código não é aberto. Tudo acontece nesta máquina e nada é enviado para a internet.",
    },
    ESCOLHER,
    SO_UNIVERSO
  );
  if (resposta === SO_UNIVERSO) await mostrar(contexto);
  if (resposta !== ESCOLHER) return;

  const escolhidas = await vscode.window.showOpenDialog({
    title: "Pastas com os seus projetos",
    openLabel: "Ler estas pastas",
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: true,
    defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
  });
  if (!escolhidas?.length) return;

  await lerEMostrar(
    contexto,
    escolhidas.map((u) => u.fsPath)
  );
}

/** Um aviso de progresso no canto da tela, com botão de cancelar. Cancelou: devolve undefined. */
function comProgresso<T>(title: string, tarefa: (avisar: (message: string) => void, cancelado: () => boolean) => Promise<T>) {
  return vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title, cancellable: true },
    async (progresso, sinal): Promise<T | undefined> => {
      const r = await tarefa(
        (message) => progresso.report({ message }),
        () => sinal.isCancellationRequested
      );
      return sinal.isCancellationRequested ? undefined : r;
    }
  );
}

/** O Git guarda quem assinou cada commit, mas só a pessoa sabe quais assinaturas são dela. */
async function perguntarAutores(contexto: vscode.ExtensionContext, autores: Autor[]): Promise<string[] | undefined> {
  const antes = contexto.globalState.get<string[]>(AUTORES) ?? [];
  const escolhidos = await vscode.window.showQuickPick(
    autores.map((a) => ({
      label: a.nome || "(sem nome)",
      description: a.email,
      detail: a.commits === 1 ? "1 commit" : `${a.commits} commits`,
      picked: a.reconhecido || antes.includes(a.email),
      email: a.email,
    })),
    {
      title: "Qual destes autores é você?",
      placeHolder: "Marque todos os que são você. A escolha fica só nesta máquina.",
      canPickMany: true,
      matchOnDescription: true,
      ignoreFocusOut: true,
    }
  );
  return escolhidos?.map((e) => e.email);
}

/** Sem `emails`, pergunta quem é você antes de ler os commits. */
async function lerEMostrar(contexto: vscode.ExtensionContext, pastas: string[], emails?: string[]) {
  try {
    const procura = await comProgresso("SkillVerse procurando os seus projetos", (avisar, cancelado) =>
      procurarAutores(pastas, avisar, cancelado)
    );
    if (!procura) return;
    if (!procura.autores.length) {
      await mostrar(contexto);
      void vscode.window.showWarningMessage(
        'Não encontrei commits nessas pastas. Para tentar outras, use o comando "SkillVerse: Escolher pastas e ler de novo".'
      );
      avisarFalhas(procura.falhas);
      return;
    }

    if (!emails?.length) {
      emails = await perguntarAutores(contexto, procura.autores);
      if (!emails) return; // fechou a pergunta com Esc
      if (!emails.length) {
        void vscode.window.showInformationMessage("Nenhum autor marcado, então não li nenhum commit.");
        return;
      }
      await contexto.globalState.update(PASTAS, pastas);
      await contexto.globalState.update(AUTORES, emails);
    }

    const meus = emails;
    const folhas = compilarFolhas(await lerDado(contexto, "apelidos.json"));
    const leitura = await comProgresso("SkillVerse lendo os seus commits", (avisar, cancelado) =>
      lerGit(procura.repos, meus, folhas, avisar, cancelado)
    );
    if (!leitura) return;

    const dados = montarDados(leitura);
    const temMapa = Object.keys(dados.real).length > 0;
    await mostrar(contexto, temMapa ? dados : undefined);

    if (!temMapa)
      void vscode.window.showWarningMessage(
        `Encontrei ${leitura.geral.commits} commits seus nessas pastas, pouco para acender o mapa. ` +
          'Para tentar outras, use o comando "SkillVerse: Escolher pastas e ler de novo".'
      );
    avisarFalhas([...procura.falhas, ...leitura.falhas]);
  } catch (erro) {
    if (!(erro instanceof GitAusente)) throw erro;
    void vscode.window.showErrorMessage("O SkillVerse precisa do Git instalado para ler os seus commits. Instale em git-scm.com e reabra o VS Code.");
  }
}

function avisarFalhas(falhas: string[]) {
  if (!falhas.length) return;
  void vscode.window.showWarningMessage(
    `O Git não conseguiu ler ${falhas.length} repositório(s): ${falhas.join(", ")}. Para ver o motivo, rode "git log" dentro da pasta.`
  );
}

async function mostrar(contexto: vscode.ExtensionContext, dados?: DadosDoMapa) {
  const modelo = await lerDado(contexto, "universo.html");
  if (!painel) {
    painel = vscode.window.createWebviewPanel("skillverse.mapa", "SkillVerse", vscode.ViewColumn.Active, {
      enableScripts: true,
      localResourceRoots: [], // a página não pode ler nenhum arquivo do disco
      retainContextWhenHidden: true, // não refaz o "Big Bang" a cada troca de aba
    });
    painel.onDidDispose(() => {
      painel = undefined;
    });
  }
  painel.webview.html = montarPagina(modelo, randomBytes(16).toString("hex"), dados);
  painel.reveal();
}

function lerDado(contexto: vscode.ExtensionContext, arquivo: string): Promise<string> {
  return readFile(vscode.Uri.joinPath(contexto.extensionUri, "dados", arquivo).fsPath, "utf-8");
}
