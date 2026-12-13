import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { test } from "node:test";
import { Script } from "node:vm";
import { criarApelidos } from "../apelidos";
import { compilarFolhas } from "../folhas";
import { lerDependencias, lerGit, procurarAutores, type Sinal } from "../fonteGit";
import { montarPagina } from "../pagina";
import { estadoDe, montarDados } from "../regras";

const dados = path.join(__dirname, "..", "..", "dados");
const folhas = compilarFolhas(readFileSync(path.join(dados, "apelidos.json"), "utf-8"));
const modelo = readFileSync(path.join(dados, "universo.html"), "utf-8");

const sinal = (s: Partial<Sinal>): Sinal => ({ commits: 0, comIa: 0, deps: 0, repos: 0, commitsNosRepos: 0, iaNosRepos: 0, ...s });

test("lê só os commits do dono, separa os de IA e monta o mapa", async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), "skillverse-"));
  const repo = path.join(raiz, "projeto");
  const git = (...args: string[]) => execFileSync("git", ["-c", "commit.gpgsign=false", "-C", repo, ...args], { stdio: "pipe" });
  const commit = (arquivo: string, conteudo: string, mensagem: string, ...extras: string[]) => {
    writeFileSync(path.join(repo, arquivo), conteudo);
    git("add", "-A");
    git("commit", "-m", mensagem, ...extras);
  };
  try {
    mkdirSync(repo);
    git("init");
    git("config", "user.name", "Dev Teste");
    git("config", "user.email", "dev@exemplo.test");

    for (let i = 0; i < 6; i++) commit("app.py", `print(${i})`, `passo ${i}`);
    for (let i = 0; i < 5; i++) commit("tela.css", `a{top:${i}px}`, `estilo ${i}\n\nCo-Authored-By: Claude <x@exemplo.test>`);
    commit("package.json", '{"dependencies":{"react":"1"}}', "dependencias");
    commit("outro.go", "package main", "de outra pessoa", "--author=Outra Pessoa <outra@exemplo.test>");

    const procura = await procurarAutores([raiz]);
    assert.deepEqual(procura.falhas, []);
    assert.deepEqual(procura.autores, [
      { email: "dev@exemplo.test", nome: "Dev Teste", commits: 12, reconhecido: true },
      { email: "outra@exemplo.test", nome: "Outra Pessoa", commits: 1, reconhecido: false },
    ]);

    const leitura = await lerGit(procura.repos, ["dev@exemplo.test"], folhas);
    assert.deepEqual(leitura.falhas, []);
    assert.equal(leitura.geral.commits, 12);
    assert.equal(leitura.geral.comIa, 5);
    assert.equal(leitura.nos.get("back.go"), undefined);

    const mapa = montarDados(leitura);
    assert.deepEqual(mapa.real["back.python"], ["praticado"]);
    assert.deepEqual(mapa.real["front.css"], ["ia"]);
    assert.deepEqual(mapa.real["front.react"], ["praticado"]);
    assert.deepEqual(mapa.real["fund.git"], ["praticado"]);
  } finally {
    await rm(raiz, { recursive: true, force: true, maxRetries: 3 });
  }
});

test("repositório sem identidade configurada: lista os autores e lê os que a pessoa marcar", async () => {
  const raiz = mkdtempSync(path.join(tmpdir(), "skillverse-"));
  const repo = path.join(raiz, "projeto");
  const configAntes = process.env.GIT_CONFIG_GLOBAL;
  const sistemaAntes = process.env.GIT_CONFIG_NOSYSTEM;
  const voltar = (nome: string, valor?: string) => {
    if (valor === undefined) delete process.env[nome];
    else process.env[nome] = valor;
  };
  try {
    // Finge uma máquina nova: o Git não sabe quem é o dono.
    const vazio = path.join(raiz, "config-vazia");
    writeFileSync(vazio, "");
    process.env.GIT_CONFIG_GLOBAL = vazio;
    process.env.GIT_CONFIG_NOSYSTEM = "1";

    mkdirSync(repo);
    const git = (...args: string[]) => execFileSync("git", ["-C", repo, ...args], { stdio: "pipe" });
    const commitDe = (nome: string, email: string, arquivo: string) => {
      writeFileSync(path.join(repo, arquivo), email);
      git("add", "-A");
      git("-c", `user.name=${nome}`, "-c", `user.email=${email}`, "commit", "-m", "passo");
    };
    git("init");
    commitDe("Dev", "Dev@Antigo.test", "a.py");
    commitDe("Dev", "dev@antigo.test", "b.py");
    commitDe("Dev no Trabalho", "dev@novo.test", "c.py");
    commitDe("Outra Pessoa", "outra-dev@novo.test", "d.go");

    const procura = await procurarAutores([raiz]);
    assert.deepEqual(procura.falhas, []);
    assert.equal(procura.autores.length, 3);
    assert.ok(procura.autores.every((a) => !a.reconhecido));
    assert.deepEqual(procura.autores[0], { email: "dev@antigo.test", nome: "Dev", commits: 2, reconhecido: false });

    const leitura = await lerGit(procura.repos, ["dev@antigo.test", "dev@novo.test"], folhas);
    assert.equal(leitura.geral.commits, 3);
    assert.equal(leitura.nos.get("back.python")?.commits, 3);
    assert.equal(leitura.nos.get("back.go"), undefined);

    assert.equal((await lerGit(procura.repos, [], folhas)).geral.commits, 0);
  } finally {
    voltar("GIT_CONFIG_GLOBAL", configAntes);
    voltar("GIT_CONFIG_NOSYSTEM", sistemaAntes);
    await rm(raiz, { recursive: true, force: true, maxRetries: 3 });
  }
});

test("prata só com mais da metade dos commits com marca de IA", () => {
  assert.equal(estadoDe(sinal({ commits: 10, comIa: 5 })), "praticado");
  assert.equal(estadoDe(sinal({ commits: 10, comIa: 6 })), "ia");
  assert.equal(estadoDe(sinal({ deps: 1, commitsNosRepos: 4, iaNosRepos: 4 })), "ia");
});

test("dependências de manifestos diferentes", () => {
  assert.deepEqual(lerDependencias("package.json", '{"dependencies":{"react":"1"},"devDependencies":{"vite":"2"}}'), ["react", "vite"]);
  assert.deepEqual(lerDependencias("package.json", "quebrado"), []);
  assert.deepEqual(lerDependencias("requirements.txt", "flask==3\npandas>=2"), ["flask", "pandas"]);
  assert.deepEqual(lerDependencias("App.csproj", '<PackageReference Include="Dapper" Version="2" />'), ["Dapper"]);
});

test("apelidos nascem das áreas mais fortes", () => {
  const dadosFortes = new Map([["dados.sql", 50], ["dados.postgres", 40], ["devops.cicd", 5], ["devops.containers", 5]]);
  assert.deepEqual(criarApelidos(dadosFortes), {
    profissional: "Bancos de Dados, com foco em DevOps",
    gamer: "Arquivista das Nuvens",
  });

  const full = new Map([["front.css", 20], ["front.react", 20], ["back.node", 20], ["back.rest", 20]]);
  assert.deepEqual(criarApelidos(full), { profissional: "Desenvolvimento Full Stack", gamer: "Artífice dos Dois Mundos" });

  assert.equal(criarApelidos(new Map([["fund.git", 900]])).profissional, "Perfil em formação");
});

test("a página não acessa a internet nem deixa um dado fechar o script", () => {
  const mapa = montarDados({ nos: new Map(), fora: new Map([["</script><b>", sinal({ commits: 9 })]]), geral: sinal({ commits: 9 }), falhas: [] });
  const html = montarPagina(modelo, "abc123", mapa);
  assert.ok(!html.includes("fonts.googleapis.com"));
  assert.ok(html.includes("default-src 'none'"));
  assert.ok(!html.includes("</script><b>"));
  assert.ok(!html.includes("<script>"));

  // Os dois scripts (dados e universo) precisam ser JavaScript válido. Aqui só compila, não executa.
  const scripts = [...html.matchAll(/<script nonce="abc123">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  assert.equal(scripts.length, 2);
  for (const codigo of scripts) new Script(codigo);
});
