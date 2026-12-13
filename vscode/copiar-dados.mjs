// Copia o universo do plugin para dentro da extensão.
// O original fica só em plugins/skillverse/dados: uma fonte, duas ferramentas.
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const origem = join(aqui, "..", "plugins", "skillverse", "dados");
const destino = join(aqui, "dados");

mkdirSync(destino, { recursive: true });
for (const arquivo of ["universo.html", "apelidos.json"]) {
  copyFileSync(join(origem, arquivo), join(destino, arquivo));
  console.log("Copiado:", arquivo);
}
