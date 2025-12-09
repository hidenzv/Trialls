import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../discord/utils/discordSafe.js';
const db = getQuickDB();
export async function getCommandsLogChannel(guild) {
    try {
        const quick = (await db.get(`logs_${guild.id}`)) || {};
        const id = quick['comandos'];
        if (!id)
            return undefined;
        const ch = guild.channels.cache.get(id);
        return ch && ch.isTextBased() ? ch : undefined;
    }
    catch {
        return undefined;
    }
}
export async function sendCommandLog(guild, payload) {
    const target = await getCommandsLogChannel(guild);
    if (!target)
        return;
    await safeSend(target, payload);
}
// Health check: valida se o canal de comandos está configurado e pertence ao guild
export async function validateLogsConfig(guild) {
    try {
        const quick = (await db.get(`logs_${guild.id}`)) || {};
        const keys = [
            { key: 'comandos', label: 'comandos' },
            { key: 'entrada_saida', label: 'entrada_saida' },
            { key: 'mensagens', label: 'mensagens' }
        ];
        for (const { key, /*label*/ } of keys) {
            const id = quick[key];
            if (!id) {
                continue;
            }
            const ch = guild.channels.cache.get(id);
            if (!ch) {
                continue;
            }
            if (!ch.isTextBased()) {
                continue;
            }
        }
    }
    catch (e) {
        return;
    }
}
