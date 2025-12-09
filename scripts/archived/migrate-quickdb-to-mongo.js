// ARCHIVED: este script migrava de QuickDB (`quick.db`) para MongoDB.
// A migração foi concluída; este arquivo foi movido para arquivamento para referência.
// Não execute este script em ambiente de produção.

#!/usr/bin/env node
import dotenv from 'dotenv';
import { QuickDB } from 'quick.db';
import mongoose from 'mongoose';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __dirname = join(fileURLToPath(import.meta.url), '..');

const MONGO_URI = process.env.MONGO_URI;
const DATABASE_NAME = process.env.DATABASE_NAME || 'database';

if (!MONGO_URI) {
    console.error('MONGO_URI não definido em .env. Abortando.');
    process.exit(1);
}

// importa o schema existente para garantir compatibilidade
import guildSchemaModule from '../../build/database/schemas/guild.js';

async function main() {
    console.log('Conectando ao MongoDB...');
    await mongoose.connect(MONGO_URI, { dbName: DATABASE_NAME });
    // guildSchema pode ser exportado como named `guildSchema` ou default
    const guildSchema = guildSchemaModule.guildSchema ?? guildSchemaModule.default ?? guildSchemaModule;
    const Guild = mongoose.model('guild', guildSchema, 'guilds');

    // inicializa QuickDB (usa o arquivo padrão do projeto)
    const qdb = new QuickDB();

    // Verificar se QuickDB tem método all()
    if (typeof qdb.all !== 'function') {
        console.error('A instância de QuickDB não expõe `all()`. Verifique a versão do `quick.db`.');
        await mongoose.disconnect();
        process.exit(1);
    }

    console.log('Lendo todas as chaves do QuickDB...');
    const all = await qdb.all(); // retorna [{ id, value }]
    const guildEntries = all.filter(e => typeof e.id === 'string' && e.id.startsWith('guild_'));

    console.log(`Encontradas ${guildEntries.length} entradas de guild no QuickDB.`);

    let migrated = 0;
    for (const entry of guildEntries) {
        try {
            const key = entry.id; // ex: guild_123456
            const guildId = key.replace(/^guild_/, '');
            const data = entry.value ?? entry.data ?? {};

            const payload = {
                id: guildId,
                channels: (data.channels) ? data.channels : {},
                defense: (data.defense) ? data.defense : { allowedUsers: [] },
                prefix: data.prefix ?? undefined,
                ticketsCounter: data.ticketsCounter ?? undefined
            };

            // Remover campos undefined
            Object.keys(payload).forEach(k => payload[k] === undefined && delete payload[k]);

            await Guild.findOneAndUpdate({ id: guildId }, { $set: payload }, { upsert: true, new: true });
            migrated++;
            console.log(`Migrado: ${guildId}`);
        }
        catch (err) {
            console.error('Erro ao migrar entrada', entry.id, err);
        }
    }

    console.log(`Migração concluída. Total migrado: ${migrated}`);
    await mongoose.disconnect();
    process.exit(0);
}

main().catch(async (err) => {
    console.error('Erro na migração:', err);
    try { await mongoose.disconnect(); }
    catch { }
    process.exit(1);
});
