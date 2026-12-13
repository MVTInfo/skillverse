# SkillVerse: o universo das suas skills

Plugin do Claude Code que lê as suas sessões e os seus commits **nesta máquina** e acende um universo da tecnologia com o que você domina, o que faz com a IA e o que está aprendendo. Nada sai do seu computador.

![Mapa pessoal de um dev full stack fictício](docs/mapa.png)

> As imagens mostram um perfil **fictício** de dev full stack, gerado a partir de [`exemplo/`](exemplo/). Nenhum dado real.

## O universo

17 áreas, 255 habilidades e 305 ligações numa esfera sem centro. Cada ligação puxa como gravidade, e quanto mais o universo depende de uma habilidade, maior ela fica.

![Universo completo](docs/universo.png)

Cada estado aparece de um jeito:

| Aparência | Significado |
|---|---|
| Borda dourada | **Dominado**: você decide, corrige e testa a IA nesse assunto |
| Borda prata | **Com a IA**: o trabalho existe, mas a IA fez a parte pesada |
| Arco azul (1 a 5) | **Em treinamento** |
| Tracejado | **Ao seu alcance**: o próximo passo natural |
| Neblina | O que ainda não apareceu. Áreas novas se abrem quando você chega perto |

Clique numa habilidade para ver o que a leitura encontrou, o que vem antes e o que ela abre:

![Nó aberto mostrando evidências](docs/no.png)

## Instalar

**No app desktop do Claude:** Configurações → Plugins → Adicionar → **Fazer upload de plugin**, e escolha o `skillverse-<versão>.zip` da página de releases.

**No Claude Code de terminal:**

```
/plugin marketplace add MVTInfo/skillverse
/plugin install skillverse@skillverse-local
```

Depois, numa conversa nova:

```
/skillverse:mapa
```

Para deixar projetos de fora: `/skillverse:mapa NomeDoProjeto OutroProjeto`.

Vai testar? Veja o [guia do testador](TESTAR.md).

## Como funciona

1. **Consentimento.** O Claude explica o que vai ler e espera o seu sim.
2. **Coletor** (`scripts/coletor.py`). Lê `~/.claude/projects`, mascara senhas, tokens, IPs, e-mails, CPFs e CNPJs, e grava em `~/.skillverse/`:
   - `sinais.json`: tecnologias encontradas em comandos, arquivos editados e textos, ligadas aos nós do universo pelos apelidos;
   - `resumo.txt`: suas mensagens mascaradas e sem repetição.
3. **Avaliação.** O Claude lê o resumo e escreve `~/.skillverse/avaliacao.json`: o que é dourado, prata ou treinamento, com evidências genéricas.
   - o coletor também lê os **seus commits** (`git log`) nos repositórios em que você trabalhou: arquivos alterados, dependências declaradas, datas e quantos commits foram feitos com IA. Nunca lê o código. Use `--procurar <pasta>` para incluir outros repositórios, `--autor` para outra identidade, ou `--sem-git` para desligar.
4. **Gerador** (`scripts/gerar.py`). Junta tudo no modelo do universo e abre `~/.skillverse/mapa.html`.

Nada é enviado para a internet pelos scripts. A avaliação do passo 3 passa pela sua conversa com o Claude, como qualquer outra mensagem. Para apagar tudo, apague a pasta `~/.skillverse`.

## Ver o exemplo sem instalar

```
python plugins/skillverse/scripts/gerar.py --pasta exemplo
```

Links diretos no mapa: `mapa.html#modo=uni` abre o universo completo e `mapa.html#no=front.react` abre uma habilidade.

## Onde está cada coisa

```
.claude-plugin/marketplace.json     catálogo (o que o /plugin marketplace add lê)
plugins/skillverse/
├── .claude-plugin/plugin.json      nome, versão e descrição do plugin
├── commands/mapa.md                o comando /skillverse:mapa (instruções para o Claude)
├── scripts/coletor.py              SkillVerse: lê e mascara os transcripts, gera os sinais
├── scripts/fonte_git.py            adaptador do Git: seus commits viram sinais
├── scripts/gerar.py                junta sinais + avaliação e gera o mapa
└── dados/
    ├── apelidos.json               as folhas: tecnologia e apelidos -> nó do universo
    ├── nos.json                    lista dos 255 nós válidos
    └── universo.html               o universo com gravidade, sem dados de ninguém
exemplo/                            perfil fictício usado nas imagens
docs/                               imagens deste README
```

## Para incluir uma tecnologia nova

Acrescente uma linha em `plugins/skillverse/dados/apelidos.json`, apontando para o nó certo. Se ela ainda não tem conceito no universo, coloque em `"fora"`.

## Limitações conhecidas

- Precisa de Python 3 instalado.
- Lê o Claude Code e o Git. Outras IAs entram depois, com adaptadores.
- Os sinais objetivos são simples: uma palavra pode aparecer fora de contexto. A avaliação pode marcar esses casos como `"apagar"`.
- Cada execução lê tudo de novo. A leitura incremental, com histórico, vem na versão 0.2.

## Créditos

Gratidão, Senhor! 🙏 Nosso minúsculo universo dentro do Seu. Ao Seu Santo Nome, toda a honra, toda a glória e todo o louvor.

Gratidão à minha esposa e à minha filha, por me amarem e estarem sempre ao meu lado. ❤️

- **Ideia e direção:** [MVTInfo](https://github.com/MVTInfo).
- **Construído em dupla com o Claude** (Anthropic), no Claude Code: do primeiro rascunho ao universo com gravidade.
- **Primeiro validador: o Gemini** (Google). Ele ouviu a ideia ainda bruta, se empolgou com ela e ajudou a dar o primeiro passo. Obrigado, Gemini.

## Licença

MIT. Veja [LICENSE](LICENSE).
