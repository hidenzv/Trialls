# Trialls

Bot de Discord completo para gestão e proteção de comunidades, desenvolvido com
discord.js e TypeScript.

## Funcionalidades

- **Moderação** — ban, kick, mute, unmute, clear/purge, lock de canais e
  gerenciamento de cargos (addcargo, removercargo, autorole)
- **Sistema de tickets** — abertura, atendimento e registro de tickets com logs
- **Defesa automática** — proteção anti-spam, anti-link, anti-fake, anti-raid
  e punições automáticas configuráveis
- **Logs completos** — alterações de cargos e usuários, entradas e saídas,
  convites, mensagens editadas e apagadas
- **Automação de comunidade** — boas-vindas, sorteios, contadores, status do
  servidor e comandos sociais (avatar, banner, userinfo, serverinfo)

## Tecnologias

- Node.js + TypeScript
- discord.js
- MongoDB (Mongoose) e SQLite
- Validação de variáveis de ambiente com Zod
- Hospedagem na Discloud

## Como rodar

1. Instale as dependências: `npm install`
2. Crie um arquivo `.env` na raiz com as variáveis:
   - `BOT_TOKEN` — token do bot (Discord Developer Portal)
   - `MONGO_URI` — string de conexão do MongoDB (opcional)
   - `GUILD_ID` — ID do servidor principal (opcional)
3. Inicie o bot: `npm start`

> Nunca compartilhe seu arquivo `.env` nem o token do bot publicamente.

## Autor

Gabriel Alves — [github.com/hidenzv](https://github.com/hidenzv)
