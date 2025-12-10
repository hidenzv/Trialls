# Migration to MongoDB (Trialls)

Resumo:
- O projeto foi migrado de `quick.db` (json.sqlite) para MongoDB com Mongoose.
- MongoDB agora é a fonte primária de dados em runtime — o adaptador `qdb` opera em modo "Mongo-first".

O que foi feito:
- Implementado adaptador `build/database/adapter.js` que lê/grava preferencialmente em Mongo (`guilds`, `kv`, `tickets`, `members`) e faz fallback em memória quando Mongo não estiver disponível.
- Migração completa executada e verificada: os dados do antigo `json.sqlite` foram copiados para as coleções Mongo correspondentes.
- Scripts de suporte e utilitários que dependiam de `quick.db` foram removidos ou ajustados.
- O arquivo `json.sqlite` foi removido da workspace.
- Dependências `quick.db`, `lodash.get` e `lodash.set` foram removidas do `package.json`.

Como rodar localmente:
- Configure `.env` com `MONGO_URI` e `DATABASE_NAME`.
- Inicie o bot:

  node --env-file .env ./build/index.js

- Verificações úteis (na raiz do repo):

  node .\scripts\verify-migration.js     # verifica consistência entre dump antigo e Mongo (se você tiver um dump)
  node .\scripts\check-guild.js <GUILD_ID>  # inspeciona documento em guilds
  node .\scripts\inspect-key.js "<KEY>"     # inspeciona chave e mostra timestamp do antigo json.sqlite (se existir)

Observações importantes:
- Se você precisar gerar um novo dump do antigo `json.sqlite`, será preciso reinstalar `quick.db` ou usar `better-sqlite3` com `scripts/dump-quickdb.js` (o script de dump lê o arquivo sqlite diretamente e não requer quick.db).
- O migrador automático foi deixado como no-op por segurança. Se for necessário reexecutar uma migração a partir de `quick.db`, restaure `quick.db` nas dependências, rode os scripts de migração antigos e depois remova novamente.

Contato:
- Se quiser que eu faça o commit final das mudanças (mensagem sugerida abaixo), diga `commit` e eu escrevo a mensagem sugerida para você aplicar/localmente ou eu posso criar um patch para aplicar.

Mensagem de commit sugerida:

"chore(migration): promote MongoDB as primary storage; remove quick.db fallback\n\n- Implemented Mongo-first adapter\n- Migrated data and verified consistency\n- Removed quick.db and lodash.get/set deps\n- Cleaned up migration scripts and removed local sqlite file\"
