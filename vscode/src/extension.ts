import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import * as vscode from "vscode";
import { montarPagina } from "./pagina";

let painel: vscode.WebviewPanel | undefined;

/** O VS Code chama esta função na primeira vez que um comando da extensão é usado. */
export function activate(contexto: vscode.ExtensionContext) {
  contexto.subscriptions.push(
    vscode.commands.registerCommand("skillverse.abrirMapa", () => abrirMapa(contexto))
  );
}

async function abrirMapa(contexto: vscode.ExtensionContext) {
  if (trazerParaFrente()) return;

  const arquivo = vscode.Uri.joinPath(contexto.extensionUri, "dados", "universo.html").fsPath;
  const modelo = await readFile(arquivo, "utf-8");

  // Outro clique pode ter aberto o painel enquanto o arquivo era lido.
  if (trazerParaFrente()) return;

  painel = vscode.window.createWebviewPanel("skillverse.mapa", "SkillVerse", vscode.ViewColumn.Active, {
    enableScripts: true,
    localResourceRoots: [], // a página não pode ler nenhum arquivo do disco
    retainContextWhenHidden: true, // não refaz o "Big Bang" a cada troca de aba
  });
  painel.onDidDispose(() => {
    painel = undefined;
  });
  painel.webview.html = montarPagina(modelo, randomBytes(16).toString("hex"));
}

/** Se o mapa já está aberto, mostra ele de novo em vez de abrir outro. */
function trazerParaFrente(): boolean {
  if (!painel) return false;
  painel.reveal();
  return true;
}
