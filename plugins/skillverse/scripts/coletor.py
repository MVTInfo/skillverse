"""SkillVerse - o coletor local do SkillVerse (o motor por dentro).

Lê os transcripts do Claude Code que ficam NESTA máquina (~/.claude/projects),
mascara segredos e grava dois arquivos na pasta de saída (padrão ~/.skillverse):

  sinais.json  -> sinais objetivos: tecnologias encontradas em comandos,
                  arquivos editados e textos, já ligadas aos nós do universo
  resumo.txt   -> suas mensagens, mascaradas e sem repetição, para a
                  avaliação de comportamento (questionou, reprovou, refinou)

Nada é enviado para a internet. Este script só lê e escreve arquivos locais.
"""
import argparse, collections, glob, json, os, re, shutil, sys
from datetime import datetime, timezone

AQUI = os.path.dirname(os.path.abspath(__file__))
DADOS = os.path.join(AQUI, "..", "dados")

# ---------------------------------------------------------------- segredos
MASCARAS = [
    (r"(?i)(senha|password|passwd|pwd|secret|token|api[_-]?key|apikey|chave)\s*[:=]\s*\S+", r"\1=[OCULTO]"),
    (r"(?i)(user id|uid|usuario|user)\s*=\s*[^;\s]+;\s*(password|pwd)\s*=\s*[^;\s]+", "[CONEXAO OCULTA]"),
    (r"sk-[A-Za-z0-9_\-]{16,}", "[CHAVE OCULTA]"),
    (r"gh[pousr]_[A-Za-z0-9]{20,}", "[TOKEN OCULTO]"),
    (r"AKIA[0-9A-Z]{16}", "[CHAVE OCULTA]"),
    (r"eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]+", "[JWT OCULTO]"),
    (r"-----BEGIN [A-Z ]*PRIVATE KEY-----.*?-----END [A-Z ]*PRIVATE KEY-----", "[CHAVE PRIVADA OCULTA]"),
    (r"\b[A-Fa-f0-9]{32,}\b", "[HEX OCULTO]"),
    (r"\b[A-Za-z0-9+/]{40,}={0,2}", "[BASE64 OCULTO]"),
    (r"\b(?:\d{1,3}\.){3}\d{1,3}\b", "[IP]"),
    (r"[\w.+-]+@[\w-]+\.[\w.]+", "[EMAIL]"),
    (r"\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b", "[CPF]"),
    (r"\b\d{2}\.?\d{3}\.?\d{3}/?\d{4}-?\d{2}\b", "[CNPJ]"),
]
MASCARAS = [(re.compile(p, re.S), r) for p, r in MASCARAS]

def mascarar(t):
    for p, r in MASCARAS:
        t = p.sub(r, t)
    return t

# ---------------------------------------------------------------- sinais de comportamento
COMPORTAMENTO = {
    "questionou": r"\b(por ?qu[eê]|tem certeza|n[aã]o concordo|discordo|mas e se|ser[aá] que|qual a diferen[cç]a|vale a pena|why|are you sure)\b",
    "corrigiu": r"\b(est[aá] errado|n[aã]o [eé] isso|errou|voc[eê] esqueceu|faltou|n[aã]o era isso|incorreto|ainda n[aã]o funciona|n[aã]o bateu|reprov|that'?s wrong)\b",
    "refinou": r"\b(concordo,? mas|ok,? mas|sim,? mas|em vez de|ao inv[eé]s|prefiro|melhor seria|ajusta)\b",
    "pediu_passo_a_passo": r"\b(passo a passo|me mostra antes|mostra antes de mudar|com calma)\b",
}
COMPORTAMENTO = {k: re.compile(v, re.I) for k, v in COMPORTAMENTO.items()}

RUIDO = re.compile(r"^\s*(<task-notification>|<artifact-|<command-|<local-command|This session is being continued|\[Request interrupted|The app was quit|Background \(from)", re.I)


def texto(content):
    if isinstance(content, str):
        return content
    return "\n".join(b.get("text", "") for b in content or [] if isinstance(b, dict) and b.get("type") == "text")


def compilar_apelidos():
    cfg = json.load(open(os.path.join(DADOS, "apelidos.json"), encoding="utf-8"))
    def prep(spec):
        rx = None
        if spec.get("texto"):
            rx = re.compile(r"(?<![\w-])(?:" + "|".join(spec["texto"]) + r")(?![\w-])", re.I)
        arq = re.compile("|".join(spec["arquivo"]), re.I) if spec.get("arquivo") else None
        return {"rx": rx, "arq": arq, "cmd": set(c.lower() for c in spec.get("cmd", [])), "ext": set(e.lower() for e in spec.get("ext", []))}
    return {k: prep(v) for k, v in cfg["nos"].items()}, {k: prep(v) for k, v in cfg["fora"].items()}


def main():
    ap = argparse.ArgumentParser(description="SkillVerse, o coletor local do SkillVerse")
    ap.add_argument("--origem", default=os.path.expanduser("~/.claude/projects"))
    ap.add_argument("--saida", default=os.path.expanduser("~/.skillverse"))
    ap.add_argument("--excluir", nargs="*", default=[], help="pedaços do nome de projetos que não devem ser lidos")
    ap.add_argument("--max-resumo", type=int, default=60000, help="tamanho máximo do resumo, em caracteres")
    ap.add_argument("--sem-git", action="store_true", help="não ler o histórico do Git")
    ap.add_argument("--repos", nargs="*", default=[], help="repositórios Git extras para ler")
    ap.add_argument("--procurar", nargs="*", default=[], help="pastas onde procurar repositórios Git (até 4 níveis)")
    ap.add_argument("--autor", nargs="*", default=[], help="e-mails ou nomes extras seus nos commits")
    a = ap.parse_args()
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    # Exclusão vazia ("" ou espaços) casaria com todo projeto e pularia tudo: ignora.
    a.excluir = [x.strip().strip("\"'").strip() for x in a.excluir]
    a.excluir = [x for x in a.excluir if x]
    if a.excluir:
        print("Projetos excluídos (pedaços do nome):", ", ".join(a.excluir))

    os.makedirs(a.saida, exist_ok=True)
    nos, fora = compilar_apelidos()
    cont = {k: collections.Counter() for k in nos}
    proj_no = {k: set() for k in nos}
    cont_fora = collections.Counter(); proj_fora = collections.defaultdict(set)
    comp = collections.Counter()
    mensagens, vistas = [], set()
    projetos_lidos, sessoes = [], 0
    cwds = set()

    for pasta in sorted(glob.glob(os.path.join(a.origem, "*"))):
        nome = os.path.basename(pasta)
        if any(x.lower() in nome.lower() for x in a.excluir):
            continue
        arquivos = glob.glob(os.path.join(pasta, "*.jsonl"))
        if not arquivos:
            continue
        projetos_lidos.append(nome); sessoes += len(arquivos)
        for arq in arquivos:
            with open(arq, encoding="utf-8", errors="replace") as fh:
                for linha in fh:
                    try:
                        o = json.loads(linha)
                    except Exception:
                        continue
                    if o.get("cwd"):
                        cwds.add(o["cwd"])
                    if o.get("isSidechain") or o.get("isMeta"):
                        continue
                    c = (o.get("message") or {}).get("content")
                    alvos_txt, cmds, exts, caminhos = [], [], [], []
                    if o.get("type") == "user":
                        if isinstance(c, list) and any(isinstance(b, dict) and b.get("type") == "tool_result" for b in c):
                            continue
                        t = re.sub(r"<system-reminder>.*?</system-reminder>", "", texto(c), flags=re.S).strip()
                        if not t or RUIDO.search(t):
                            continue
                        for k, rx in COMPORTAMENTO.items():
                            if rx.search(t):
                                comp[k] += 1
                        comp["mensagens"] += 1
                        alvos_txt.append(t)
                        chave = re.sub(r"\s+", " ", t)[:200]
                        if chave not in vistas:
                            vistas.add(chave)
                            mensagens.append((nome, mascarar(re.sub(r"\s+", " ", t))))
                    elif o.get("type") == "assistant" and isinstance(c, list):
                        for b in c:
                            if not isinstance(b, dict) or b.get("type") != "tool_use":
                                continue
                            inp = b.get("input") or {}
                            fp = inp.get("file_path") or inp.get("notebook_path")
                            if fp and b.get("name") in ("Edit", "Write", "MultiEdit", "NotebookEdit"):
                                exts.append(os.path.splitext(fp)[1].lower())
                                caminhos.append(fp.replace("\\", "/"))
                            cmd = inp.get("command")
                            if isinstance(cmd, str) and b.get("name") in ("Bash", "PowerShell"):
                                alvos_txt.append(cmd)
                                for parte in re.split(r"[|;&\n]+", cmd):
                                    w = parte.strip().split()
                                    if w:
                                        cmds.append(os.path.basename(w[0]).lower().removesuffix(".exe"))
                    if not (alvos_txt or cmds or exts):
                        continue
                    junto = "\n".join(alvos_txt)
                    for grupo, alvo_cont, alvo_proj in ((nos, None, None), (fora, None, None)):
                        for k, spec in grupo.items():
                            n_txt = len(spec["rx"].findall(junto)) if spec["rx"] and junto else 0
                            n_cmd = sum(1 for x in cmds if x in spec["cmd"])
                            n_ext = sum(1 for x in exts if x in spec["ext"])
                            if spec["arq"]:
                                n_ext += sum(1 for x in caminhos if spec["arq"].search(x))
                            if not (n_txt or n_cmd or n_ext):
                                continue
                            if grupo is nos:
                                cont[k]["texto"] += n_txt; cont[k]["comando"] += n_cmd; cont[k]["arquivo"] += n_ext
                                proj_no[k].add(nome)
                            else:
                                cont_fora[k] += n_txt + n_cmd + n_ext; proj_fora[k].add(nome)

    # ---- Git: seus commits nos repositórios desta máquina
    git_info = None
    if not a.sem_git and not shutil.which("git"):
        print("Git não encontrado nesta máquina; o mapa sai só com as sessões.")
    elif not a.sem_git:
        sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
        import fonte_git
        candidatos = list(cwds) + a.repos
        for pasta in a.procurar:
            candidatos += fonte_git.procurar_repos(pasta)
        candidatos = [c for c in candidatos if not any(x.lower() in c.lower() for x in a.excluir)]
        git_info = fonte_git.coletar(candidatos, nos, fora, a.autor)
        for k, g in git_info["nos"].items():
            cont[k]["git"] += g["commits"] + g["deps"]
        if git_info["commits"]:
            # usar o Git já é sinal de Git: o histórico inteiro conta para fund.git
            git_info["nos"]["fund.git"] = git_info["geral"]
            cont["fund.git"]["git"] += git_info["commits"]
        for k, g in git_info["fora"].items():
            cont_fora[k] += g["commits"] + g["deps"]

    # ---- sinais.json
    sinais = {
        "gerado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "sessoes": sessoes,
        "projetos": len(projetos_lidos),
        "comportamento": dict(comp),
        "nos": {k: {"total": sum(v.values()), "fontes": dict(v), "projetos": len(proj_no[k])}
                for k, v in sorted(cont.items(), key=lambda kv: -sum(kv[1].values())) if sum(v.values())},
        "fora_do_mapa": {k: {"total": v, "projetos": len(proj_fora[k])} for k, v in cont_fora.most_common()},
    }
    if git_info:
        sinais["git"] = {"repos": git_info["repos"], "commits": git_info["commits"], "com_ia": git_info["com_ia"]}
        for k, g in git_info["nos"].items():
            if k in sinais["nos"]:
                sinais["nos"][k]["git"] = g
        for k, g in git_info["fora"].items():
            if k in sinais["fora_do_mapa"]:
                sinais["fora_do_mapa"][k]["git"] = g
    json.dump(sinais, open(os.path.join(a.saida, "sinais.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    # ---- resumo.txt (amostra uniforme se passar do limite)
    linhas = [f"[{p}] {m[:300]}{' (...)' if len(m) > 300 else ''}" for p, m in mensagens]
    total = sum(len(l) + 1 for l in linhas)
    if total > a.max_resumo and linhas:
        passo = total / a.max_resumo
        linhas = [linhas[int(i * passo)] for i in range(int(len(linhas) / passo))]
    with open(os.path.join(a.saida, "resumo.txt"), "w", encoding="utf-8") as out:
        out.write(f"# Suas mensagens, mascaradas ({len(linhas)} de {len(mensagens)} sem repetição)\n")
        out.write("\n".join(linhas))

    print(f"Lidas {sessoes} sessões em {len(projetos_lidos)} projetos.")
    print(f"{len(sinais['nos'])} habilidades com sinais objetivos; {len(sinais['fora_do_mapa'])} tecnologias fora do mapa.")
    print(f"Arquivos gravados em {a.saida}: sinais.json, resumo.txt")


if __name__ == "__main__":
    sys.exit(main())
