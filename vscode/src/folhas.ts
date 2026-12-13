/** Uma folha liga uma tecnologia (apelidos, extensões, arquivos) a um nó do universo. */
export interface Folha {
  texto?: RegExp;
  arquivo?: RegExp;
  extensoes: Set<string>;
}

interface FolhaCrua {
  texto?: string[];
  arquivo?: string[];
  ext?: string[];
}

export interface Folhas {
  nos: Map<string, Folha>;
  fora: Map<string, Folha>;
}

// Letras, números, _ e hífen, com acentos. Evita achar "go" dentro de "código".
const LETRA = "[\\w\\u00C0-\\u024F-]";

/** Lê o apelidos.json, o mesmo arquivo usado pelo plugin do Claude. */
export function compilarFolhas(json: string): Folhas {
  const cru = JSON.parse(json) as { nos: Record<string, FolhaCrua>; fora: Record<string, FolhaCrua> };
  return { nos: compilarGrupo(cru.nos), fora: compilarGrupo(cru.fora) };
}

function compilarGrupo(grupo: Record<string, FolhaCrua>): Map<string, Folha> {
  return new Map(
    Object.entries(grupo).map(([chave, f]) => [
      chave,
      {
        texto: f.texto?.length ? new RegExp(`(?<!${LETRA})(?:${f.texto.join("|")})(?!${LETRA})`, "i") : undefined,
        arquivo: f.arquivo?.length ? new RegExp(f.arquivo.join("|"), "i") : undefined,
        extensoes: new Set((f.ext ?? []).map((e) => e.toLowerCase())),
      },
    ])
  );
}
