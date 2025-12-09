import { createEvent } from '#base';
import { logger } from '../../../shared/logger.js';
import { getOrCreateGuild } from '#database';
import { EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
function parseDurationStr(str, fallbackMinutes = 1) {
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
export default createEvent({
    name: 'defense-antlink',
    event: 'messageCreate',
    async run(message) {
        if (!message.guild)
            return;
        if (message.author.bot)
            return;
        if (message.channel.isDMBased())
            return;
        const guildId = message.guild.id;
        // Administradores não são barrados
        if (message.member?.permissions.has(PermissionFlagsBits.Administrator)) {
            logger.debug(`[ANT-LINK] Autor admin; ignorando`, { author: message.author.id });
            return;
        }
        // Whitelist via Mongo (mesma premissa do Ant-ADM)
        try {
            const doc = await getOrCreateGuild(guildId);
            const allowed = (doc?.defense?.allowedUsers ?? []);
            if (allowed.includes(message.author.id)) {
                logger.info(`[ANT-LINK] Autor whitelisted; ignorando`, { author: message.author.id });
                return;
            }
        }
        catch { }
        // Verifica se o módulo Ant-link está ativo (definido via painel/defesa)
        try {
            const enabled = (await db.get(`ant_link_${guildId}`)) || 'off';
            if (enabled !== 'on') {
                logger.debug(`[ANT-LINK] Módulo desligado no painel; ignorando`, { guild: guildId });
                return;
            }
        }
        catch (e) {
            // em caso de erro ao ler DB, continuar sem punir
            logger.error('[ANT-LINK] erro ao verificar estado do módulo', e);
            return;
        }
        const content = (message.content || '').toLowerCase();
        const linkRegex = /https?:\/\/|www\.|\.com|\.br|discord\.(gg|com\/invite)|youtube\.com|discord\.io/;
        if (!linkRegex.test(content)) {
            return;
        }
        logger.info(`[ANT-LINK] Link detectado`, { author: message.author.id, guild: guildId });
        const logsChannelId = (await db.get(`defense_${guildId}.log`)) || (await db.get(`log_ant_link_${guildId}`));
        const logs = logsChannelId ? message.guild.channels.cache.get(logsChannelId) : undefined;
        const durStr = (await db.get(`punishmentDuration_${guildId}`));
        const embed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de Mute (Ant-link)', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setColor(0xff0000)
            .setFooter({ text: `• ${message.guild.name}` })
            .setTimestamp()
            .addFields({ name: '👤 Usuário Punido', value: `> ${message.author.tag} (\`${message.author.id}\`)`, inline: true }, { name: '⌚ Tempo', value: `> \`${durStr || '1m'}\``, inline: true }, { name: '📃 Motivo', value: '> Bloqueio de links (Ant-link)', inline: true }, { name: '🔗 link', value: `> ${message.content}`, inline: true });
        if (logs && logs.isTextBased()) {
            await safeSend(logs, { embeds: [embed] });
        }
        try {
            if (message.member) {
                const durationMs = parseDurationStr(durStr, 1);
                await message.member.timeout(durationMs, 'Sistema Ant-link (Timeout)');
            }
        }
        catch { }
        try {
            await message.delete();
        }
        catch {
            // ignorar erro de permissão
        }
    }
});
