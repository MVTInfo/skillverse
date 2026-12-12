"""SkillVerse - gerador do mapa.

Junta os sinais objetivos (sinais.json, do coletor) com a avaliação de
comportamento (avaliacao.json, escrita pelo Claude na sua sessão) e gera
mapa.html: o universo com as suas luzes. Tudo local.

Regras:
  - sinal objetivo forte (5+ ocorrências ou 2+ projetos)  -> prata ("apareceu no seu trabalho")
  - a avaliação pode promover para dourado, marcar treinamento (1 a 5) ou apagar
"""
import argparse, json, os, re, sys, unicodedata, webbrowser

AQUI = os.path.dirname(os.path.abspath(__file__))
DADOS = os.path.join(AQUI, "..", "dados")
ESTADOS = {"dominado", "ia", "treinando", "apagar"}
VAZIAS = {"e", "de", "do", "da", "dos", "das", "em", "com", "para", "o", "a", "os", "as", "and", "the", "of"}


def palavras(texto):
    """Palavras significativas, sem acento e sem caixa: 'NF-e, MDF-e e DANFE' -> {nf, mdf, danfe}."""
    t = unicodedata.normalize("NFD", texto.lower())
    t = "".join(c for c in t if unicodedata.category(c) != "Mn")
    return {w for w in re.split(r"[^a-z0-9]+", t) if w and w not in VAZIAS}


def parecidos(a, b):
    """Mesma tecnologia escrita de outro jeito? 60% das palavras do maior em comum.
    'NF-e, MDF-e, CT-e e DANFE' ~ 'NF-e, NFC-e, MDF-e e DANFE', mas 'Horse (REST em Delphi)' != 'Delphi'."""
    pa, pb = palavras(a), palavras(b)
    if not pa or not pb:
        return a.strip().lower() == b.strip().lower()
    return len(pa & pb) / max(len(pa), len(pb)) >= 0.6


def main():
    ap = argparse.ArgumentParser(description="Gera o mapa do SkillVerse")
    ap.add_argument("--pasta", default=os.path.expanduser("~/.skillverse"))
    ap.add_argument("--nao-abrir", action="store_true")
    a = ap.parse_args()
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass

    sinais = json.load(open(os.path.join(a.pasta, "sinais.json"), encoding="utf-8"))
    cam_av = os.path.join(a.pasta, "avaliacao.json")
    av = json.load(open(cam_av, encoding="utf-8")) if os.path.exists(cam_av) else {}
    validos = {n["no"] for n in json.load(open(os.path.join(DADOS, "nos.json"), encoding="utf-8"))["nos"]}

    real, evid, avisos = {}, {}, []
    for no, s in sinais.get("nos", {}).items():
        if no not in validos:
            continue
        f, g = s.get("fontes", {}), s.get("git")
        evid[no] = []
        n_claude = sum(v for x, v in f.items() if x != "git")
        if n_claude:
            partes = [f"{f[x]} em {nome}" for x, nome in (("comando", "comandos"), ("arquivo", "arquivos editados"), ("texto", "textos")) if f.get(x)]
            evid[no].append(f"Nas sessões com IA: {n_claude} vezes em {s['projetos']} projeto(s) ({', '.join(partes)})")
        if g and (g["commits"] or g["deps"]):
            if g["commits"]:
                periodo = g["primeiro"] if g["primeiro"] == g["ultimo"] else f"de {g['primeiro']} a {g['ultimo']}"
                frase = f"No Git: {g['commits']} commit(s) seus em {g['repos']} repositório(s), {periodo}, {round(100 * g['com_ia'] / g['commits'])}% com IA"
                if g["deps"]:
                    frase += f"; dependência declarada em {g['deps']} repositório(s)"
            else:
                frase = f"No Git: dependência declarada em {g['deps']} repositório(s) em que você trabalha"
            evid[no].append(frase)
        forte_claude = n_claude >= 5 or s["projetos"] >= 2
        forte_git = bool(g) and (g["commits"] >= 5 or g["repos"] >= 2 or g["deps"] >= 1)
        if forte_claude or forte_git:
            real[no] = ["ia"]

    for no, e in (av.get("estados") or {}).items():
        if no not in validos:
            avisos.append(f"nó desconhecido na avaliação: {no}")
            continue
        estado = (e.get("estado") or "").lower()
        if estado not in ESTADOS:
            avisos.append(f"estado inválido em {no}: {estado}")
            continue
        if estado == "apagar":
            real.pop(no, None)
        elif estado == "treinando":
            real[no] = ["treinando", max(1, min(5, int(e.get("nivel", 1))))]
        else:
            real[no] = [estado]
        if e.get("evidencias"):
            evid[no] = list(e["evidencias"]) + evid.get(no, [])

    fora = []
    for x in [k for k, v in sinais.get("fora_do_mapa", {}).items() if v.get("total", 0) >= 5] + list(av.get("fora_extra", [])):
        if not any(parecidos(x, y) for y in fora):
            fora.append(x)
    resumo = {k: av.get(k) for k in ("titulo", "cargo", "retrato", "brilha", "explorando", "autonomia", "nao_ve") if av.get(k)}
    resumo["sessoes"], resumo["projetos"] = sinais.get("sessoes", 0), sinais.get("projetos", 0)

    data = {"real": real, "evid": evid, "fora": fora, "resumo": resumo}
    modelo = open(os.path.join(DADOS, "universo.html"), encoding="utf-8").read()
    bloco = "<script>window.SKILLVERSE_DATA = " + json.dumps(data, ensure_ascii=False).replace("</", "<\\/") + ";</script>"
    html = modelo.replace("<!--SKILLVERSE_DATA-->", bloco, 1)
    saida = os.path.join(a.pasta, "mapa.html")
    open(saida, "w", encoding="utf-8").write(html)

    contagem = {}
    for v in real.values():
        contagem[v[0]] = contagem.get(v[0], 0) + 1
    print(f"Mapa gerado: {saida}")
    print(f"Dourados: {contagem.get('dominado', 0)} | Prata: {contagem.get('ia', 0)} | Em treinamento: {contagem.get('treinando', 0)} | Fora do mapa: {len(fora)}")
    for x in avisos:
        print("Aviso:", x)
    if not a.nao_abrir:
        webbrowser.open("file:///" + saida.replace("\\", "/"))


if __name__ == "__main__":
    sys.exit(main())
