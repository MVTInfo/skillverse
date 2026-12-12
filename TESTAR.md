# Testar o SkillVerse

Obrigado por testar! O SkillVerse foi calibrado com um dev só. Agora precisamos saber se o mapa é justo para **você**.

## Antes de começar

- Você precisa usar o **Claude Code** (app desktop, terminal ou extensão do VS Code) e ter **algumas sessões** nele. Quanto mais, melhor.
- Precisa do **Python 3**. Para conferir, rode `python --version` no terminal. Se não tiver, baixe em python.org; no Windows, marque "Add Python to PATH" na instalação.

## Instalar (5 minutos)

**App desktop do Claude:**
1. Baixe o `skillverse-<versão>.zip` que você recebeu.
2. Abra Configurações → Plugins → Adicionar → **Fazer upload de plugin** e escolha o zip.
3. Abra uma **conversa nova** na aba Code e digite `/skillverse:mapa`.

**Claude Code de terminal:**
```
/plugin marketplace add MVTInfo/skillverse
/plugin install skillverse@skillverse-local
```
Depois, numa sessão nova: `/skillverse:mapa`.

## Sua privacidade

- Tudo roda no seu computador. Os scripts não enviam nada para lugar nenhum.
- O Claude lê um resumo **mascarado** das suas mensagens, sem senhas, tokens, IPs, e-mails, CPFs ou CNPJs, dentro da sua própria conversa.
- Para não ler um projeto: `/skillverse:mapa NomeDoProjeto`.
- Para apagar tudo: apague a pasta `.skillverse` na sua pasta de usuário.
- **Não precisa nos mandar o seu mapa.** Mande só o que estiver confortável em mostrar.

## O que queremos saber

Responda o que puder, pelo canal em que recebeu o convite ou abrindo uma *issue* de feedback no GitHub:

1. **Funcionou?** Instalou e gerou o mapa de primeira? Se deu erro, qual foi a mensagem?
2. **O título e o cargo combinam com você?** De 0 a 10.
3. **Os dourados são justos?** Tem algo dourado que você não domina, ou algo que você domina e ficou de fora?
4. **O que ficou "fora do mapa"?** Copie a lista. Ela mostra quais tecnologias ainda faltam no universo.
5. **Você se sentiu bem ao ver o mapa?** Motivado, indiferente ou julgado? Aqui o tom precisa ser sempre de progresso.
6. **Seu perfil:** área principal (front, back, mobile, dados, infra...) e anos de experiência.
7. **Usa outra IA além do Claude?** Qual? Ela entra nos próximos adaptadores.

Um print do mapa ajuda muito, se você quiser mandar.
