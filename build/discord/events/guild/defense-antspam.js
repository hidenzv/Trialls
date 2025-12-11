import { createEvent } from '#base';
import { logger } from '../../../shared/logger.js';
import { getOrCreateGuild } from '#database';
import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { qdb } from '#database';
import { safeSend } from '../../utils/discordSafe.js';
import { cachedGet } from '../../../database/guildCache.js';
const db = qdb;
const WINDOW_MS = 5000; // janela de 5s
const MSG_LIMIT_FALLBACK = 7; // limite padrão
const TIMEOUT_MINUTES = 5; // timeout de 5 minutos
function parseDurationStr(str, fallbackMinutes = TIMEOUT_MINUTES) {
    if (!str)
        return fallbackMinutes * 60 * 1000;
    const m = str.match(/^([0-9]+)([smhd])$/);
    if (!m)
        return fallbackMinutes * 60 * 1000;
    const val = Number(m[1]);
    const unit = m[2];
    const mul = unit === 's' ? 1000 : unit === 'm' ? 60 * 1000 : unit === 'h' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    return val * mul;
}
const counters = new Map();
export default createEvent({
    name: 'defense-antspam',
    event: 'messageCreate',
    async run(message) {
        const guild = message.guild;
        if (!guild || message.author.bot)
            return;
        const guildId = guild.id;
        const antSpamToggle = (await cachedGet(`antspam_${guildId}`)) === 'on';
        if (!antSpamToggle) {
                //logger.debug(`[ANT-SPAM] Toggle off`, { guild: guildId });
            return;
        }
        const member = message.member;
        if (!member)
            return;
        if (member.permissions.has(PermissionFlagsBits.ManageMessages) || member.permissions.has(PermissionFlagsBits.Administrator)) {
            //logger.debug(`[ANT-SPAM] Autor com permissão; ignorando`, { author: message.author.id });
            return;
        }
        const limit = (await cachedGet(`spamLimit_${guildId}`)) || MSG_LIMIT_FALLBACK;
        // Whitelist via Mongo: pular punição se autor estiver permitido
        try {
            const doc = await getOrCreateGuild(guildId);
            const allowed = (doc?.defense?.allowedUsers ?? []);
            if (allowed.includes(message.author.id)) {
                //logger.info(`[ANT-SPAM] Autor whitelisted; ignorando`, { author: message.author.id });
                return;
            }
        }
        catch { }
        const key = `${guildId}:${message.author.id}`;
        const now = Date.now();
        const cur = counters.get(key);
        if (!cur || now > cur.resetAt) {
            counters.set(key, { count: 1, resetAt: now + WINDOW_MS });
        }
        else {
            cur.count += 1;
            counters.set(key, cur);
        }
        const current = counters.get(key);
        if (current.count >= Number(limit)) {
            counters.delete(key);
                //logger.info(`[ANT-SPAM] Limite excedido`, { author: message.author.id, guild: guildId, count: current.count, limit });
            try {
                const durStr = (await cachedGet(`punishmentDuration_${guildId}`));
                const durationMs = parseDurationStr(durStr, TIMEOUT_MINUTES);
                await member.timeout(durationMs, `Anti-spam: excesso de mensagens (>${limit} em ${(WINDOW_MS / 1000).toFixed(0)}s)`);
            }
            catch { }
            try {
                if (message.channel.isTextBased()) {
                    await message.channel.bulkDelete(Number(limit));
                }
            }
            catch { }
            const logId = (await cachedGet(`defense_${guildId}.log`)) || (await cachedGet(`log_ant_spam_${guildId}`));
            const logChannel = logId ? guild.channels.cache.get(logId) : null;
            const durStr = (await cachedGet(`punishmentDuration_${guildId}`));
            const embed = new EmbedBuilder()
                .setColor(0xffaa00)
                .setAuthor({ name: 'Sistema de Mute (Ant-Spam)', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setDescription(`Usuário ${member} excedeu o limite de mensagens na janela.`)
                .addFields({ name: 'Limite', value: `${limit} msgs / ${(WINDOW_MS / 1000).toFixed(0)}s`, inline: true }, { name: 'Ação', value: `Timeout de \`${durStr || `${TIMEOUT_MINUTES}m`}\``, inline: true })
                .setTimestamp(new Date());
            if (logChannel && logChannel.isTextBased()) {
                try {
                    await safeSend(logChannel, { embeds: [embed] });
                }
                catch { }
            }
        }
    }
});
