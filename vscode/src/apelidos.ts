/**
 * Os dois apelidos do dev, criados só por regras: sem IA e sem internet.
 *
 * - Profissional: as áreas mais fortes. Nunca diz júnior, pleno ou sênior,
 *   porque contar commits não prova isso.
 * - Gamer: a área principal dá a classe, a segunda dá o complemento. As classes
 *   foram escolhidas para servir a qualquer pessoa.
 */
interface Area {
  profissao: string;
  foco: string;
  classe: string;
  complemento: string;
}

const AREAS: Record<string, Area> = {
  fund: { profissao: "Desenvolvimento de Software", foco: "Fundamentos", classe: "Viajante", complemento: "dos Fundamentos" },
  ux: { profissao: "UX e Design", foco: "UX e Design", classe: "Retratista", complemento: "das Formas" },
  front: { profissao: "Desenvolvimento Front-end", foco: "Front-end", classe: "Artífice", complemento: "das Interfaces" },
  mobile: { profissao: "Desenvolvimento Mobile", foco: "Mobile", classe: "Nômade", complemento: "das Telas Vivas" },
  games: { profissao: "Desenvolvimento de Jogos", foco: "Jogos", classe: "Ilusionista", complemento: "dos Mundos Virtuais" },
  hw: { profissao: "Sistemas Embarcados", foco: "Embarcados", classe: "Alquimista", complemento: "dos Circuitos" },
  quantum: { profissao: "Computação Quântica", foco: "Computação Quântica", classe: "Vidente", complemento: "do Salto Quântico" },
  cripto: { profissao: "Criptografia", foco: "Criptografia", classe: "Enigmista", complemento: "dos Segredos" },
  cyber: { profissao: "Cibersegurança", foco: "Cibersegurança", classe: "Sentinela", complemento: "das Muralhas" },
  redes: { profissao: "Redes de Computadores", foco: "Redes", classe: "Navegante", complemento: "das Rotas" },
  devops: { profissao: "DevOps e Nuvem", foco: "DevOps", classe: "Comandante", complemento: "das Nuvens" },
  linux: { profissao: "Infraestrutura e Sistemas", foco: "Infraestrutura", classe: "Druida", complemento: "do Terminal" },
  back: { profissao: "Desenvolvimento Back-end", foco: "Back-end", classe: "Arcanista", complemento: "das Engrenagens" },
  arq: { profissao: "Arquitetura de Software", foco: "Arquitetura", classe: "Estrategista", complemento: "das Grandes Torres" },
  dados: { profissao: "Bancos de Dados", foco: "Dados", classe: "Arquivista", complemento: "dos Dados" },
  ml: { profissao: "Ciência de Dados", foco: "Machine Learning", classe: "Oráculo", complemento: "dos Padrões" },
  ia: { profissao: "IA Aplicada", foco: "IA Aplicada", classe: "Porta-voz", complemento: "das Máquinas" },
};

export interface Apelidos {
  profissional: string;
  gamer: string;
}

/** Recebe os nós acesos ("front.react") e quantos sinais cada um teve. */
export function criarApelidos(acesos: Map<string, number>): Apelidos {
  const areas = new Map<string, { pontos: number; nos: number }>();
  for (const [no, sinais] of acesos) {
    if (no === "fund.git") continue; // todo mundo aqui usa Git: não diferencia ninguém
    const id = no.split(".")[0];
    if (!AREAS[id]) continue;
    const a = areas.get(id) ?? { pontos: 0, nos: 0 };
    // O logaritmo impede que uma única tecnologia com mil commits decida tudo.
    a.pontos += Math.log2(2 + sinais);
    a.nos++;
    areas.set(id, a);
  }

  // Uma habilidade isolada não define uma área.
  const ordem = [...areas].filter(([, a]) => a.nos >= 2).sort((x, y) => y[1].pontos - x[1].pontos);
  if (!ordem.length) return { profissional: "Perfil em formação", gamer: "Viajante do SkillVerse" };

  const topo = ordem[0][1].pontos;
  const pontos = (id: string) => areas.get(id)?.pontos ?? 0;
  const principais = ordem.slice(0, 3).map(([id]) => id);
  const fullStack =
    principais.includes("front") &&
    principais.includes("back") &&
    Math.min(pontos("front"), pontos("back")) >= 0.4 * Math.max(pontos("front"), pontos("back"));

  const usadas = fullStack ? ["front", "back"] : [ordem[0][0]];
  const focos = ordem
    .filter(([id, a]) => !usadas.includes(id) && id !== "fund" && a.pontos >= 0.25 * topo)
    .slice(0, 2)
    .map(([id]) => id);

  const base = fullStack ? "Desenvolvimento Full Stack" : AREAS[usadas[0]].profissao;
  const profissional = focos.length ? `${base}, com foco em ${focos.map((id) => AREAS[id].foco).join(" e ")}` : base;

  const gamer = fullStack
    ? "Artífice dos Dois Mundos"
    : `${AREAS[usadas[0]].classe} ${AREAS[focos[0] ?? usadas[0]].complemento}`;

  return { profissional, gamer };
}
