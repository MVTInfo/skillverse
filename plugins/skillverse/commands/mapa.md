---
description: Lê suas sessões do Claude Code nesta máquina e acende o seu mapa de habilidades
argument-hint: "[projetos a excluir, separados por espaço]"
allowed-tools: Bash, Read, Write
---

Você vai gerar o **mapa de habilidades SkillVerse** do usuário. Responda sempre em português do Brasil, com tom positivo: aqui se mostra progresso, nunca rótulo negativo ou deboche.

## Regras de privacidade (obrigatórias)

- Tudo roda nesta máquina. Não envie nada para nenhum serviço externo, não use WebFetch nem curl.
- Leia só os arquivos gerados pelo coletor em `~/.skillverse/` (já mascarados). Não abra os transcripts brutos.
- Não copie para a avaliação nomes de clientes, empresas, pessoas, IPs, caminhos de servidor ou trechos de código. Escreva evidências genéricas ("um ERP de fábrica", "um app de vendas").

## Passo 1: pedir consentimento

Antes de rodar qualquer coisa, diga ao usuário em poucas linhas o que vai acontecer:
- o coletor lê os registros do Claude Code em `~/.claude/projects` desta máquina;
- o coletor também lê o histórico dos **seus commits** (`git log`) nos repositórios em que ele trabalhou com o Claude: só conta arquivos alterados, dependências e datas, nunca lê o código;
- senhas, tokens, IPs, e-mails, CPFs e CNPJs são mascarados antes de qualquer leitura;
- você (Claude) vai ler um resumo mascarado das mensagens dele para avaliar o comportamento, e isso passa por esta conversa como qualquer outra mensagem;
- projetos a excluir: `$ARGUMENTS` (se vazio, nenhum).

Pergunte se pode seguir e espere um sim.

## Passo 2: coletar

Rode o coletor (use `python` no Windows ou `python3` no macOS e Linux).

Se o usuário **não** passou projetos a excluir, rode sem `--excluir`:

```
python "${CLAUDE_PLUGIN_ROOT}/scripts/coletor.py"
```

Se passou, acrescente cada nome depois de `--excluir`, sem aspas vazias:

```
python "${CLAUDE_PLUGIN_ROOT}/scripts/coletor.py" --excluir $ARGUMENTS
```

Opções do Git, se o usuário pedir:
- `--procurar <pasta>`: procura repositórios em outra pasta (até 4 níveis), por exemplo a pasta onde ficam todos os projetos dele;
- `--autor <email ou nome>`: inclui commits feitos com outra identidade;
- `--sem-git`: não lê o Git.

## Passo 3: avaliar

Leia `~/.skillverse/sinais.json` e `~/.skillverse/resumo.txt`. A lista de nós válidos está em `${CLAUDE_PLUGIN_ROOT}/dados/nos.json`.

Os sinais objetivos já acendem em prata tudo que apareceu no trabalho. Seu papel é julgar **comportamento**, usando esta régua:

- **dominado** (dourado): ele decide, corrige ou reprova a IA nesse assunto; resolve sozinho; ensina regras de negócio; testa e encontra erro.
- **ia** (prata): o trabalho existe, mas a IA fez a parte pesada e ele aprovou.
- **treinando** com `nivel` de 1 a 5: ele perguntou o básico, travou, errou de contexto (ex.: rodou no lugar errado) ou está começando. 1 = primeiro contato, 5 = quase dominando.
- **apagar**: um sinal objetivo que foi engano (ex.: a palavra apareceu, mas o assunto era outro).

Como ler o Git (`sinais.json > nos > <nó> > git`): `commits` seus que tocaram o assunto, `com_ia` quantos deles foram feitos com IA, `meses` com atividade, `primeiro` e `ultimo` mês. Muitos commits, em muitos meses e com pouca IA, reforçam **dominado**, mas só junto com o comportamento nas conversas. Commits quase todos com IA, sem decisão dele nas conversas, ficam em **ia**. O que parou há mais de um ano merece ser citado na evidência ("parado desde ...").

Escreva todos os textos da avaliação **falando com o usuário, na segunda pessoa** ("você testa cada entrega", "o código que você escreve na IDE"), nunca "ele". Quem lê o mapa é o próprio dev.

Em `fora_extra`, não repita o que já está em `sinais.json > fora_do_mapa`, nem com outra grafia. Um item por tecnologia.

Lembre que quem domina um assunto pergunta pouco sobre ele. Na dúvida entre dois estados, escolha o mais baixo e diga isso na evidência.

Escreva `~/.skillverse/avaliacao.json` neste formato:

```json
{
  "titulo": "Uma classe de jogo que resume o dev, em até 5 palavras",
  "cargo": "Cargos reais equivalentes no mercado",
  "retrato": "Duas frases sobre como ele trabalha com a IA",
  "brilha": "Onde ele é forte",
  "explorando": "Onde ele está aprendendo agora",
  "autonomia": "Como ele questiona, corrige e testa a IA, com os números de sinais.json > comportamento",
  "nao_ve": "O que esta leitura não consegue ver neste caso",
  "estados": {
    "dados.sql": { "estado": "dominado", "evidencias": ["frase curta e genérica"] },
    "mobile.rn": { "estado": "treinando", "nivel": 2, "evidencias": ["..."] }
  },
  "fora_extra": ["tecnologias importantes do trabalho dele que não existem no universo"]
}
```

## Passo 4: gerar o mapa

```
python "${CLAUDE_PLUGIN_ROOT}/scripts/gerar.py"
```

O gerador abre `~/.skillverse/mapa.html` no navegador. Termine com: o título, três destaques, um próximo passo concreto (um nó em treinamento perto de virar dourado) e o caminho do arquivo. Lembre o usuário de que ele pode apagar a pasta `~/.skillverse` quando quiser.
