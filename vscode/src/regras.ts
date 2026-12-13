/** Transforma as contagens do Git no mapa. Aqui ninguém fica dourado: contar não prova domínio. */
import { criarApelidos } from "./apelidos";
import type { LeituraGit, Sinal } from "./fonteGit";

export type Estado = "praticado" | "ia";

/** O formato que o universo.html espera em window.SKILLVERSE_DATA. */
export interface DadosDoMapa {
  real: Record<string, [Estado]>;
  evid: Record<string, string[]>;
  fora: string[];
  resumo: {
    origem: "git";
    titulo: string;
    cargo: string;
    commits: number;
    repos: number;
    nao_ve: string;
  };
}

const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** Acende com 5 commits, ou 2 repositórios, ou uma dependência declarada. Mesma régua do plugin. */
const forte = (s: Sinal) => s.commits >= 5 || s.repos >= 2 || s.deps >= 1;

/** Mais da metade com marca de IA: prata. Senão: praticado. */
export function estadoDe(s: Sinal): Estado {
  // Sem commit direto na tecnologia, vale o jeito de trabalhar nos repositórios que dependem dela.
  const [total, ia] = s.commits ? [s.commits, s.comIa] : [s.commitsNosRepos, s.iaNosRepos];
  return ia * 2 > total ? "ia" : "praticado";
}

export function evidencia(s: Sinal): string {
  const declarada = `dependência declarada em ${plural(s.deps, "repositório", "repositórios")}`;
  if (!s.commits) return `No Git: ${declarada} em que você trabalha.`;
  const periodo = s.primeiro === s.ultimo ? `em ${s.primeiro}` : `de ${s.primeiro} a ${s.ultimo}`;
  const ia = s.comIa ? `${Math.round((100 * s.comIa) / s.commits)}% com marca de IA` : "nenhum com marca de IA";
  return (
    `No Git: ${plural(s.commits, "commit seu", "commits seus")} em ${plural(s.repos, "repositório", "repositórios")}, ` +
    `${periodo}, ${ia}${s.deps ? `; ${declarada}` : ""}.`
  );
}

export function montarDados(leitura: LeituraGit): DadosDoMapa {
  const nos = new Map(leitura.nos);
  // Usar o Git já é sinal de Git: o histórico inteiro conta.
  if (leitura.geral.commits) nos.set("fund.git", leitura.geral);

  const real: DadosDoMapa["real"] = {};
  const evid: DadosDoMapa["evid"] = {};
  const acesos = new Map<string, number>();
  for (const [no, s] of nos) {
    evid[no] = [evidencia(s)];
    if (!forte(s)) continue;
    real[no] = [estadoDe(s)];
    acesos.set(no, s.commits + s.deps);
  }

  const fora = [...leitura.fora]
    .filter(([, s]) => s.commits + s.deps >= 5)
    .sort((a, b) => b[1].commits + b[1].deps - (a[1].commits + a[1].deps))
    .map(([nome]) => nome);

  const { profissional, gamer } = criarApelidos(acesos);
  return {
    real,
    evid,
    fora,
    resumo: {
      origem: "git",
      titulo: gamer,
      cargo: profissional,
      commits: leitura.geral.commits,
      repos: leitura.geral.repos,
      nao_ve:
        "O que esta leitura não vê: o Git só sabe que houve IA quando o commit registra isso. " +
        "Código copiado de um chat ou completado pelo editor aparece como Praticado. " +
        "E nada fica dourado sozinho, porque contar commits não prova domínio.",
    },
  };
}
