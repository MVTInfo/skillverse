/**
 * Lê o histórico dos SEUS commits e transforma em contagens.
 * É a versão em TypeScript do fonte_git.py, do plugin do Claude.
 *
 * Nunca grava nada nos repositórios e nunca acessa a internet. Do conteúdo dos
 * arquivos, só abre os que declaram dependências (package.json, pom.xml...).
 */
import { execFile } from "node:child_process";
import { readdir } from "node:fs/promises";
import * as path from "node:path";
import type { Folha, Folhas } from "./folhas";

/** O que o Git contou sobre uma tecnologia. */
export interface Sinal {
  commits: number;
  comIa: number;
  /** Em quantos repositórios ela aparece como dependência declarada. */
  deps: number;
  repos: number;
  /** Total de commits seus nos repositórios que declaram a dependência. */
  commitsNosRepos: number;
  iaNosRepos: number;
  primeiro?: string;
  ultimo?: string;
}

/** Um repositório. O id é a pasta .git dele, para não contar o mesmo duas vezes. */
export interface Repo {
  id: string;
  pasta: string;
}

/** Alguém que assinou commits. O e-mail, em minúsculas, é o que diferencia uma pessoa da outra. */
export interface Autor {
  email: string;
  nome: string;
  commits: number;
  /** O nome ou o e-mail bate com a configuração do Git em algum repositório. */
  reconhecido: boolean;
}

export interface Procura {
  repos: Repo[];
  autores: Autor[];
  /** Repositórios encontrados que o Git não conseguiu ler. */
  falhas: string[];
}

export interface LeituraGit {
  nos: Map<string, Sinal>;
  fora: Map<string, Sinal>;
  geral: Sinal;
  /** Repositórios encontrados que o Git não conseguiu ler. */
  falhas: string[];
}

export class GitAusente extends Error {}

const MARCA_DE_IA =
  /co-authored-by:[^\n]*(?:claude|copilot|cursor|gemini|codex|aider|devin|openai|anthropic|windsurf|kiro)|generated with \[?claude code|🤖 generated/gi;
const MANIFESTO =
  /(^|\/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|Pipfile|[^/]+\.csproj|go\.mod|pom\.xml|build\.gradle(\.kts)?|composer\.json|pubspec\.yaml|Gemfile|Cargo\.toml)$/i;
const IGNORAR = /(^|\/)(node_modules|vendor|dist|build|bin|obj|\.venv|venv|__pycache__|packages)\//i;
const MAX_COMMITS = 20000;

/** Devolve a saída do comando, ou undefined se o Git recusou. */
function git(repo: string, args: string[], timeout = 120_000): Promise<string | undefined> {
  const seguro = ["-c", "core.fsmonitor=false", "-c", "core.quotePath=false", "-c", "log.showSignature=false"];
  return new Promise((resolve, reject) => {
    execFile(
      "git",
      [...seguro, "-C", repo, ...args],
      {
        timeout,
        maxBuffer: 256 * 1024 * 1024,
        windowsHide: true,
        encoding: "utf8",
        env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", GIT_NO_LAZY_FETCH: "1" },
      },
      (erro, saida) => {
        if (erro && (erro as { code?: unknown }).code === "ENOENT") reject(new GitAusente());
        else resolve(erro ? undefined : saida);
      }
    );
  });
}

/** Procura repositórios dentro de uma pasta, até 4 níveis abaixo. */
export async function procurarRepos(pasta: string, niveis = 4): Promise<string[]> {
  let itens;
  try {
    itens = await readdir(pasta, { withFileTypes: true });
  } catch {
    return []; // sem permissão para ler: segue em frente
  }
  if (itens.some((i) => i.name === ".git")) return [pasta];
  if (niveis === 0) return [];

  const achados: string[] = [];
  for (const i of itens) {
    if (!i.isDirectory() || i.name.startsWith(".") || IGNORAR.test(i.name + "/")) continue;
    achados.push(...(await procurarRepos(path.join(pasta, i.name), niveis - 1)));
  }
  return achados;
}

/** Nomes das dependências de um manifesto. Na dúvida, ignora. */
export function lerDependencias(arquivo: string, conteudo: string): string[] {
  const nome = arquivo.toLowerCase();
  const todas = (rx: RegExp) => [...conteudo.matchAll(rx)].map((m) => m[1]);

  if (nome.endsWith("package.json") || nome.endsWith("composer.json")) {
    try {
      const j = JSON.parse(conteudo);
      return ["dependencies", "devDependencies", "peerDependencies", "require", "require-dev"].flatMap((s) =>
        Object.keys(j[s] ?? {})
      );
    } catch {
      return [];
    }
  }
  if (nome.endsWith(".csproj")) return todas(/PackageReference\s+Include="([^"]+)"/gi);
  if (nome.endsWith("pom.xml")) return todas(/<artifactId>([^<]+)<\/artifactId>/g);
  if (nome.endsWith("go.mod")) return todas(/^\s*(?:require\s+)?([\w.\-]+\/[\w.\-/]+)\s+v/gm);
  return todas(/^[\s"'-]*(?:gem\s+['"]|implementation\s*\(?['"])?([A-Za-z][\w.\-:/]*)/gm);
}

interface Conta extends Omit<Sinal, "repos"> {
  repos: Set<string>;
}

const contaNova = (): Conta => ({ commits: 0, comIa: 0, deps: 0, repos: new Set(), commitsNosRepos: 0, iaNosRepos: 0 });

function contaDe(mapa: Map<string, Conta>, chave: string): Conta {
  let c = mapa.get(chave);
  if (!c) mapa.set(chave, (c = contaNova()));
  return c;
}

function somarCommit(c: Conta, repo: string, mes: string, comIa: boolean) {
  c.commits++;
  if (comIa) c.comIa++;
  c.repos.add(repo);
  if (!c.primeiro || mes < c.primeiro) c.primeiro = mes;
  if (!c.ultimo || mes > c.ultimo) c.ultimo = mes;
}

function apareceNoCommit(f: Folha, arquivos: string[], extensoes: Set<string>, mensagem: string): boolean {
  for (const e of extensoes) if (f.extensoes.has(e)) return true;
  if (f.arquivo && arquivos.some((a) => f.arquivo!.test(a))) return true;
  return f.texto?.test(mensagem) ?? false;
}

/** Acha os repositórios das pastas e quem fez commits neles. Ainda não lê mensagens nem arquivos. */
export async function procurarAutores(
  pastas: string[],
  avisar: (texto: string) => void = () => {},
  cancelado: () => boolean = () => false
): Promise<Procura> {
  const repos: Repo[] = [];
  const falhas: string[] = [];
  const vistos = new Set<string>();
  const autores = new Map<string, Autor>();

  avisar("procurando repositórios...");
  const achados = new Set<string>();
  for (const p of pastas) for (const r of await procurarRepos(p)) achados.add(r);

  // A própria pasta entra também: ela pode estar dentro de um repositório.
  for (const candidato of new Set([...achados, ...pastas])) {
    if (cancelado()) break;
    const pasta = (await git(candidato, ["rev-parse", "--show-toplevel"]))?.trim();
    const comum = (await git(candidato, ["rev-parse", "--path-format=absolute", "--git-common-dir"]))?.trim();
    if (!pasta || !comum) {
      if (achados.has(candidato)) falhas.push(candidato);
      continue;
    }
    // Duas pastas de trabalho do mesmo repositório contam uma vez só.
    const id = path.normalize(comum).toLowerCase();
    if (vistos.has(id)) continue;
    vistos.add(id);

    if (!(await git(pasta, ["rev-parse", "--verify", "HEAD"]))) continue; // repositório ainda sem commits
    avisar(path.basename(pasta));

    const saida = await git(pasta, ["log", "--no-merges", "--format=%ae%x1f%an"]);
    if (saida === undefined) {
      falhas.push(pasta);
      continue;
    }
    repos.push({ id, pasta });

    // Quem o Git acha que você é neste repositório. Pode não estar configurado.
    const meuEmail = (await git(pasta, ["config", "user.email"]))?.trim().toLowerCase();
    const meuNome = (await git(pasta, ["config", "user.name"]))?.trim();
    for (const linha of saida.split("\n")) {
      const [endereco, nome] = linha.split("\x1f");
      if (nome === undefined) continue;
      const email = endereco.toLowerCase();
      let autor = autores.get(email);
      if (!autor) autores.set(email, (autor = { email, nome, commits: 0, reconhecido: false }));
      autor.commits++;
      if ((meuEmail && email === meuEmail) || (meuNome && nome === meuNome)) autor.reconhecido = true;
    }
  }

  const ordem = (a: Autor, b: Autor) => Number(b.reconhecido) - Number(a.reconhecido) || b.commits - a.commits;
  return { repos, autores: [...autores.values()].sort(ordem), falhas };
}

/** Lê, nos repositórios achados, só os commits assinados com os e-mails escolhidos. */
export async function lerGit(
  repos: Repo[],
  emails: string[],
  folhas: Folhas,
  avisar: (texto: string) => void = () => {},
  cancelado: () => boolean = () => false
): Promise<LeituraGit> {
  const nos = new Map<string, Conta>();
  const fora = new Map<string, Conta>();
  const grupos: [Map<string, Folha>, Map<string, Conta>][] = [
    [folhas.nos, nos],
    [folhas.fora, fora],
  ];
  const geral = contaNova();
  const falhas: string[] = [];
  const meus = new Set(emails.map((e) => e.toLowerCase()));

  // Sem nenhum --author, o Git devolveria os commits de todo mundo.
  for (const { id, pasta: repo } of meus.size ? repos : []) {
    if (cancelado()) break;
    avisar(path.basename(repo));

    const saida = await git(
      repo,
      [
        "log", "--no-merges", "--no-mailmap", "--fixed-strings", "--regexp-ignore-case", `--max-count=${MAX_COMMITS}`,
        "--name-only", "--format=%x1e%aI%x1f%B%x1f", ...[...meus].map((e) => `--author=<${e}>`),
      ],
      300_000
    );
    if (saida === undefined) {
      falhas.push(repo);
      continue;
    }

    let commitsAqui = 0;
    let iaAqui = 0;
    for (const bloco of saida.split("\x1e")) {
      const [data, corpo, lista] = bloco.split("\x1f");
      if (lista === undefined) continue;

      const mes = data.slice(0, 7);
      const mensagem = corpo.replace(MARCA_DE_IA, "");
      const comIa = mensagem !== corpo;
      const arquivos = lista.split("\n").map((a) => a.trim()).filter((a) => a && !IGNORAR.test(a));
      const extensoes = new Set(arquivos.map((a) => path.posix.extname(a).toLowerCase()));

      commitsAqui++;
      if (comIa) iaAqui++;
      somarCommit(geral, id, mes, comIa);
      for (const [grupo, contas] of grupos)
        for (const [chave, folha] of grupo)
          if (apareceNoCommit(folha, arquivos, extensoes, mensagem)) somarCommit(contaDe(contas, chave), id, mes, comIa);

      // Dá uma folga para o VS Code não travar em históricos grandes.
      if (commitsAqui % 200 === 0) {
        await new Promise((r) => setImmediate(r));
        if (cancelado()) break;
      }
    }
    if (!commitsAqui) continue;

    // Dependências declaradas hoje: contam uma vez por repositório.
    const rastreados = (await git(repo, ["ls-files"])) ?? "";
    const manifestos = rastreados.split("\n").filter((a) => MANIFESTO.test(a) && !IGNORAR.test(a)).slice(0, 60);
    const deps = new Set<string>();
    for (const m of manifestos) {
      const conteudo = await git(repo, ["show", `HEAD:${m}`]);
      if (conteudo) for (const d of lerDependencias(m, conteudo)) deps.add(d.toLowerCase());
    }
    const texto = [...deps].join("\n");
    for (const [grupo, contas] of grupos)
      for (const [chave, folha] of grupo) {
        if (!folha.texto?.test(texto)) continue;
        const c = contaDe(contas, chave);
        c.deps++;
        c.repos.add(id);
        c.commitsNosRepos += commitsAqui;
        c.iaNosRepos += iaAqui;
      }
  }

  const fechar = (c: Conta): Sinal => ({ ...c, repos: c.repos.size });
  const fecharTodos = (m: Map<string, Conta>) => new Map([...m].map(([k, c]) => [k, fechar(c)]));
  return { nos: fecharTodos(nos), fora: fecharTodos(fora), geral: fechar(geral), falhas };
}
