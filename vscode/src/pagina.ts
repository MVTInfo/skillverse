import type { DadosDoMapa } from "./regras";

/**
 * Prepara o universo.html para rodar dentro do VS Code.
 *
 * - tira os links do Google Fonts (a página usa as fontes do sistema);
 * - põe uma política de segurança (CSP) que bloqueia qualquer acesso à internet;
 * - autoriza só os nossos scripts, com um código sorteado a cada abertura (nonce);
 * - entrega os dados do dev. Sem dados, abre o universo completo.
 */
export function montarPagina(modelo: string, nonce: string, dados?: DadosDoMapa): string {
  const csp = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    `script-src 'nonce-${nonce}'`,
  ].join("; ");

  // O "<" vira código para nenhum texto conseguir fechar o script antes da hora.
  const json = dados && JSON.stringify(dados).replace(/</g, "\\u003c");
  const corpo = modelo
    .replace(/<link\b[^>]*>\s*/gi, "")
    .replace("<!--SKILLVERSE_DATA-->", () => (json ? `<script>window.SKILLVERSE_DATA = ${json};</script>` : ""))
    .replace(/<script>/g, `<script nonce="${nonce}">`);

  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>body { margin: 0; padding: 0; }</style>
</head>
<body>
${corpo}
</body>
</html>`;
}
