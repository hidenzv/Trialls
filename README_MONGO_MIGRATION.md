# Migração segura: QuickDB (quick.db) → MongoDB

Este documento descreve um procedimento seguro para consolidar os dados que estavam no `quick.db` (QuickDB / collection `quick_kv` / `keyvals`) dentro do MongoDB usado pelo projeto (collection `guilds`). Também cobre verificação e rollback.

Resumo rápido
- O runtime do bot já usa um adapter (`build/database/quickAdapter.js`) que lê/escreve no Mongo e faz fallback para coleções KV legacy (`keyvals`, `quick_kv`).
- A migração pode ser feita em etapas: 1) inspeção, 2) migração de chaves prioritárias (defense, logs, autorole, tickets), 3) verificação, 4) remoção do fallback.

Antes de começar (requisitos)
- Acesso ao servidor Mongo (URI) e privilégio para criar dumps/restore.
- Fazer tudo em staging antes de rodar em produção.
- Ferramentas úteis: `mongodump`, `mongorestore`, `mongo` (shell) ou `mongosh`.

1) Backup completo (obrigatório)

No servidor onde está o Mongo, rode:

```powershell
mongodump --uri "%MONGO_URI%" --out ./backups/mongo-$(Get-Date -Format yyyyMMdd-HHmmss)
```

ou, se preferir um dump apenas das coleções envolvidas:

```powershell
mongodump --uri "%MONGO_URI%" --collection guilds --out ./backups
mongodump --uri "%MONGO_URI%" --collection keyvals --out ./backups
mongodump --uri "%MONGO_URI%" --collection quick_kv --out ./backups
```

2) Inspeção / inventário de chaves

- Use o script que já existe para escanear prefixes e priorizar a migração:

```powershell
node .\scripts\scan-keyprefixes.js
```

- Use também o teste do adapter para garantir leitura:

```powershell
node .\scripts\test-quickadapter.js
```

3) Estratégia recomendada de migração

- Migrar apenas chaves prioritárias primeiro (reduz risco):
  - `defense_<guildId>` → `guilds.{id:<guildId>}.defense`
  - `logs_<guildId>` / `logs_modal_<guildId>` → `guilds.{id:<guildId>}.channels` / `logs_modal`
  - `autorole_<guildId>` → `guilds.{id:<guildId>}.autorole`
  - `tickets_panel_<guildId>`, `tickets_functions_<guildId>`, `tickets_logs_<guildId>` → `guilds.{id:<guildId>}.tickets*`

- Não migrar inicialmente chaves de métricas/counters (`msgs_*`, `msgs_total_*`) — manter no KV ou mover para coleção dedicada `metrics`.

4) Migração manual segura (exemplo para um único guild)

Exemplo em Node (executar em ambiente que tenha `MONGO_URI` carregado):

````markdown
# Migração QuickDB → MongoDB (arquivado)

Este documento foi usado durante o processo de migração de `quick.db` (QuickDB) para MongoDB. A migração foi concluída e as ações principais já foram executadas no ambiente. Mantivemos registros e backups em `kv_migration_backup` e também exportamos arquivos de auditoria em `exports/kv_migration_backup.json` e `exports/kv_migration_backup.csv`.

Observações importantes:
- O runtime atual do bot **não** depende mais de `quick.db` ou da coleção legacy `quick_kv`; o adapter `build/database/quickAdapter.js` foi ajustado para operar apenas com `guilds` e `keyvals`.
- O script original de migração foi movido para `scripts/archived/migrate-quickdb-to-mongo.js` para referência histórica.

Se você precisa reexecutar ou auditar a migração, use os arquivos em `exports/` ou a coleção `kv_migration_backup` no MongoDB. Caso contrário, não há mais passos necessários aqui.

---
Arquivo arquivado — não há ações pendentes por padrão.

````

