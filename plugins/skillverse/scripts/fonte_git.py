"""O adaptador do Git do SkillVerse.

Lê o histórico dos SEUS commits nos repositórios desta máquina e transforma
em sinais para o universo. Funciona para qualquer dev, com ou sem IA.

O que conta como sinal (só contagens, nada de código ou nome de cliente):
  - arquivos que você alterou em cada commit (extensão e nome: .tsx, Dockerfile...)
  - dependências declaradas hoje no repositório (package.json, requirements.txt...)
  - tecnologias citadas nas mensagens dos seus commits
  - commits feitos com IA (linha "Co-Authored-By" de Claude, Copilot, Cursor...)
  - quando cada tecnologia apareceu pela primeira e pela última vez

Só roda `git log`, `git ls-files`, `git show` e `git config` em modo leitura.
"""
import json, os, re, subprocess
from collections import Counter, defaultdict

SEP_REG, SEP_CAMPO = "\x1e", "\x1f"
IA_RX = re.compile(r"(co-authored-by:[^\n]*(claude|copilot|cursor|gemini|codex|aider|devin|openai|anthropic|windsurf|kiro))"
                   r"|generated with \[?claude code|🤖 generated", re.I)
MANIFESTOS = re.compile(r"(^|/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|Pipfile|[^/]+\.csproj|go\.mod|pom\.xml|"
                        r"build\.gradle(\.kts)?|composer\.json|pubspec\.yaml|Gemfile|Cargo\.toml)$", re.I)
IGNORAR = re.compile(r"(^|/)(node_modules|vendor|dist|build|bin|obj|\.venv|venv|__pycache__|packages)/", re.I)


def git(repo, *args, timeout=120):
    try:
        r = subprocess.run(["git", "-C", repo, *args], capture_output=True, timeout=timeout,
                           encoding="utf-8", errors="replace")
    except (OSError, subprocess.TimeoutExpired):
        return ""
    return r.stdout if r.returncode == 0 else ""


def raiz_do_repo(pasta):
    """Raiz do repositório e o diretório .git comum (para não contar a mesma árvore duas vezes via worktree)."""
    if not os.path.isdir(pasta):
        return None, None
    topo = git(pasta, "rev-parse", "--show-toplevel").strip()
    comum = git(pasta, "rev-parse", "--path-format=absolute", "--git-common-dir").strip()
    return (topo or None), (os.path.normcase(os.path.normpath(comum)) if comum else None)


def procurar_repos(raiz, profundidade=4):
    achados = []
    raiz = os.path.abspath(raiz)
    base = raiz.rstrip(os.sep).count(os.sep)
    for atual, dirs, arqs in os.walk(raiz):
        if ".git" in dirs or ".git" in arqs:
            achados.append(atual)
            dirs[:] = []
            continue
        dirs[:] = [d for d in dirs if not d.startswith(".") and not IGNORAR.search(d + "/")]
        if atual.count(os.sep) - base >= profundidade:
            dirs[:] = []
    return achados


def autores_do_repo(repo, extras):
    """Seu e-mail e nome neste repositório (config local ou global) mais os informados em --autor."""
    ids = {x.strip() for x in extras if x.strip()}
    for chave in ("user.email", "user.name"):
        v = git(repo, "config", chave).strip()
        if v:
            ids.add(v)
    return sorted(ids)


def deps_do_manifesto(nome, conteudo):
    """Nomes de dependências de um manifesto. Simples e tolerante: na dúvida, ignora."""
    n = nome.lower()
    try:
        if n.endswith("package.json") or n.endswith("composer.json"):
            j = json.loads(conteudo)
            ks = []
            for sec in ("dependencies", "devDependencies", "peerDependencies", "require", "require-dev"):
                ks += list((j.get(sec) or {}).keys())
            return ks
    except Exception:
        return []
    if n.endswith(".csproj"):
        return re.findall(r'PackageReference\s+Include="([^"]+)"', conteudo, re.I)
    if n.endswith("pom.xml"):
        return re.findall(r"<artifactId>([^<]+)</artifactId>", conteudo)
    if n.endswith("go.mod"):
        return re.findall(r"^\s*(?:require\s+)?([\w.\-]+/[\w.\-/]+)\s+v", conteudo, re.M)
    # requirements, pyproject, Pipfile, Gemfile, Cargo, pubspec, gradle: primeira palavra de cada linha útil
    return re.findall(r"^[\s\"'-]*(?:gem\s+['\"]|implementation\s*\(?['\"])?([A-Za-z][\w.\-:/]*)", conteudo, re.M)


def coletar(repos, nos, fora, autores_extra=(), max_commits=20000, log=print):
    """repos: pastas candidatas. nos/fora: apelidos compilados (ver coletor.compilar_apelidos).
    Devolve {"nos": {chave: info}, "fora": {nome: info}, "repos": n, "commits": n, "com_ia": n}."""
    vistos, raizes = set(), []
    for p in repos:
        topo, comum = raiz_do_repo(p)
        if topo and comum not in vistos:
            vistos.add(comum)
            raizes.append(topo)

    est = {"nos": defaultdict(lambda: {"commits": 0, "com_ia": 0, "deps": 0, "msgs": 0, "repos": set(), "datas": []}),
           "fora": defaultdict(lambda: {"commits": 0, "com_ia": 0, "deps": 0, "msgs": 0, "repos": set(), "datas": []})}
    total_commits = total_ia = repos_com_commits = 0
    geral = {"commits": 0, "com_ia": 0, "deps": 0, "repos": set(), "datas": []}

    def bate(spec, exts, caminhos):
        if spec["ext"] and any(e in spec["ext"] for e in exts):
            return True
        return bool(spec["arq"] and any(spec["arq"].search(c) for c in caminhos))

    for idx, repo in enumerate(raizes):
        autores = autores_do_repo(repo, autores_extra)
        if not autores:
            continue
        args = ["log", "--no-merges", "--fixed-strings", f"--max-count={max_commits}", "--name-only",
                f"--format={SEP_REG}%aI{SEP_CAMPO}%B{SEP_CAMPO}"]
        for a in autores:
            args.append("--author=" + a)
        saida = git(repo, *args, timeout=300)
        commits = [c for c in saida.split(SEP_REG) if c.strip()]
        if not commits:
            continue
        repos_com_commits += 1
        rid = f"r{idx}"
        for c in commits:
            partes = c.split(SEP_CAMPO)
            if len(partes) < 3:
                continue
            data, corpo, arquivos = partes[0][:10], partes[1], [x.strip().replace("\\", "/") for x in partes[2].splitlines() if x.strip()]
            arquivos = [x for x in arquivos if not IGNORAR.search(x)]
            exts = {os.path.splitext(x)[1].lower() for x in arquivos}
            com_ia = bool(IA_RX.search(corpo))
            total_commits += 1
            total_ia += com_ia
            geral["commits"] += 1; geral["com_ia"] += com_ia; geral["repos"].add(rid); geral["datas"].append(data)
            msg = IA_RX.sub("", corpo)
            for grupo, alvo in ((nos, est["nos"]), (fora, est["fora"])):
                for k, spec in grupo.items():
                    por_arquivo = bate(spec, exts, arquivos)
                    por_msg = bool(spec["rx"] and spec["rx"].search(msg))
                    if not (por_arquivo or por_msg):
                        continue
                    e = alvo[k]
                    e["commits"] += 1
                    e["msgs"] += por_msg and not por_arquivo
                    e["com_ia"] += com_ia
                    e["repos"].add(rid)
                    e["datas"].append(data)

        # dependências declaradas hoje (presença conta uma vez por repositório)
        manifestos = [f for f in git(repo, "ls-files").splitlines() if MANIFESTOS.search(f) and not IGNORAR.search(f)][:60]
        deps = set()
        for f in manifestos:
            deps.update(d.lower() for d in deps_do_manifesto(f, git(repo, "show", "HEAD:" + f)))
        if deps:
            texto_deps = "\n".join(sorted(deps))
            for grupo, alvo in ((nos, est["nos"]), (fora, est["fora"])):
                for k, spec in grupo.items():
                    if spec["rx"] and spec["rx"].search(texto_deps):
                        alvo[k]["deps"] += 1
                        alvo[k]["repos"].add(rid)

    def fechar(d):
        out = {}
        for k, e in d.items():
            ds = sorted(e["datas"])
            meses = len({x[:7] for x in ds})
            out[k] = {"commits": e["commits"], "com_ia": e["com_ia"], "deps": e["deps"], "repos": len(e["repos"]),
                      "meses": meses, "primeiro": ds[0][:7] if ds else None, "ultimo": ds[-1][:7] if ds else None}
        return out

    log(f"Git: {total_commits} commits seus em {repos_com_commits} de {len(raizes)} repositório(s); {total_ia} feitos com IA.")
    return {"nos": fechar(est["nos"]), "fora": fechar(est["fora"]), "geral": fechar({"_": geral})["_"], "repos": repos_com_commits,
            "commits": total_commits, "com_ia": total_ia}
