# Migração QuickDB → MongoDB

Este documento descreve passos seguros para migrar dados armazenados no `quick.db` (QuickDB) para o MongoDB usado pelo projeto.

Importante: faça um backup do arquivo do QuickDB (por exemplo `database.sqlite`) antes de qualquer migração e teste em um ambiente de staging.

Pré-requisitos
- Ter `MONGO_URI` configurado em `.env` apontando para a base de destino (pode ser uma base de teste primeiro).
-- Instalar dependências: `npm install` (o projeto não instala `quick.db` por padrão — se precisar rodar o script de migração, instale `quick.db` temporariamente: `npm i quick.db`).

Script incluído
- `scripts/migrate-quickdb-to-mongo.js`: varre todas as chaves do QuickDB e migra entradas cujo `id` comece por `guild_` para a collection `guilds` no MongoDB, usando o schema existente em `build/database/schemas/guild.js`.

````markdown
# Migração QuickDB → MongoDB (arquivado)

Este arquivo foi usado como referência durante a migração de `quick.db` para MongoDB. A migração foi concluída e os passos operacionais foram executados; mantemos dados históricos em `kv_migration_backup` e em `exports/kv_migration_backup.*`.

Observações:
- O script de migração original foi movido para `scripts/archived/migrate-quickdb-to-mongo.js`.
- Não é necessário instalar `quick.db` para o funcionamento atual do projeto.

Se precisar reexecutar ou consultar a origem do processo, utilize os arquivos em `exports/` ou a collection `kv_migration_backup` no MongoDB.

````
DATABASE_NAME=database
