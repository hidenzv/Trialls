import { logger } from '../../../shared/logger.js';
import { createEvent } from '#base';
import { getOrCreateGuild } from '#database';
import { EmbedBuilder } from 'discord.js';
import { QuickDB } from 'quick.db';
import { safeSend } from '../../utils/discordSafe.js';
const db = new QuickDB();
const processedLogs = new Set();
function parseDurationStr(str, fallback = '5m') {
    const m = str?.match?.(/^([0-9]+)([smhd])$/);
    const val = m ? Number(m[1]) : Number((fallback || '5m').replace(/[^0-9]/g, '')) || 5;
    const unit = m ? m[2] : (fallback || '5m').replace(/[0-9]/g, '') || 'm';
    const mul = unit === 's' ? 1000 : unit === 'm' ? 60 * 1000 : unit === 'h' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    return val * mul;
}
export default createEvent({
    name: 'defense-antchannel',
    event: 'channelDelete',
    async run(...args) {
        const channel = args[0];
        try {
            if (!channel.guild)
                return;
            const guildId = channel.guild.id;
            const featureEnabled = await db.get(`ant_delete_channel_${guildId}`);
            if (featureEnabled === 'off') {
                logger.debug(`[ANT-CHANNEL] Toggle off`, { guild: guildId });
                return;
            }
            // Buscar auditoria com tentativas para garantir correspondência
            const sleep = (ms) => new Promise(res => setTimeout(res, ms));
            let entry;
            for (const delay of [1000, 2000, 3000]) {
                await sleep(delay);
                const audits = await channel.guild.fetchAuditLogs({ type: 12, limit: 6 }).catch(() => null);
                const found = audits ? audits.entries.find(e => e.target?.id === channel.id) : undefined;
                if (found) {
                    entry = found;
                    break;
                }
            }
            if (!entry || !entry.executor) {
                logger.debug(`[ANT-CHANNEL] Audit sem executor`, { channel: channel.id });
                return;
            }
            if (entry.executor.id === '405083054512668672')
                return;
            const now = Date.now();
            if (entry.createdTimestamp && (now - entry.createdTimestamp > 30000))
                return;
            // Evita processar duas vezes
            const logId = `${entry.id}-${entry.executor.id}-${channel.id}`;
            if (processedLogs.has(logId))
                return;
            processedLogs.add(logId);
            setTimeout(() => processedLogs.delete(logId), 30000);
            const member = await channel.guild.members.fetch(entry.executor.id).catch(() => null);
            if (!member) {
                console.debug(`[ANT-CHANNEL] Executor ${entry.executor.id} não resolvido como membro.`);
                return;
            }
            // Hierarquia/Permissões: garantir que o bot possa agir
            const me = channel.guild.members.me;
            if (!me)
                return;
            const canModerate = me.permissions.has('ModerateMembers');
            const canManageRoles = me.permissions.has('ManageRoles');
            const canManageGuild = me.permissions.has('ManageGuild') || me.permissions.has('Administrator');
            if (!canModerate && !canManageRoles && !canManageGuild) {
                logger.warn(`[ANT-CHANNEL] Bot sem permissão suficiente`, { guild: guildId, executor: member.id });
                return;
            }
            // Whitelist pelo Mongo (mesma premissa do Ant-ADM)
            let allowedUsers = [];
            try {
                const doc = await getOrCreateGuild(guildId);
                allowedUsers = (doc?.defense?.allowedUsers ?? []);
            }
            catch { }
            if (Array.isArray(allowedUsers) && allowedUsers.includes(member.id)) {
                logger.info(`[ANT-CHANNEL] Executor whitelisted; ignorando`, { executor: member.id });
                return; // executor permitido
            }
            // Incrementa contador
            let channelCount = await db.get(`channelDeleteCount_${entry.executor.id}`) || 0;
            channelCount++;
            await db.set(`channelDeleteCount_${entry.executor.id}`, channelCount);
            const logsChannelId = (await db.get(`defense_${guildId}.log`)) || (await db.get(`log_ant_channel_${guildId}`));
            const logs_channel = logsChannelId ? channel.guild.channels.cache.get(logsChannelId) : undefined;
            // Embed de log
            const embed = new EmbedBuilder()
                .setAuthor({ name: 'Sistema de Ant-delete (Channel)' })
                .setColor(0xff0000)
                .setFooter({ text: `• ${channel.guild.name}` })
                .setTimestamp()
                .addFields({ name: '👤 Usuário Detectado', value: `> <@${entry.executor.id}> (\`${entry.executor.id}\`)`, inline: true }, { name: '📺 Canal Excluído', value: `> ${channel.name} (\`${channel.id}\`)`, inline: true }, { name: '📃 Motivo', value: '> Tentativa de exclusão de canal' });
            if (logs_channel && logs_channel.isTextBased()) {
                await safeSend(logs_channel, { embeds: [embed] });
            }
            // Punição se passou do limite
            const limit = (await db.get(`channelLimit_${guildId}`)) || (await db.get(`rclimit_${guildId}`)) || 3;
            if (channelCount >= limit) {
                const durStr = (await db.get(`punishmentDuration_${guildId}`));
                const embedPunicao = new EmbedBuilder()
                    .setAuthor({ name: 'Sistema de Ant-delete (Channel)' })
                    .setColor(0xff0000)
                    .setFooter({ text: `• ${channel.guild.name}` })
                    .setTimestamp()
                    .addFields({ name: '👤 Usuário Punido', value: `> <@${entry.executor.id}> (\`${entry.executor.id}\`)`, inline: true }, { name: '⌚ Tempo', value: `> \`${durStr || '5m'}\``, inline: true }, { name: '📃 Motivo', value: `> Limite canais apagados (Channel) [**${limit}**]`, inline: true }, { name: '📺 Canal Excluído', value: `> ${channel.name} (\`${channel.id}\`)`, inline: true });
                if (logs_channel && logs_channel.isTextBased()) {
                    await safeSend(logs_channel, { embeds: [embedPunicao] });
                }
                if (member.user.bot) {
                    await channel.guild.members.ban(member.id, { reason: 'Sistema Anti-Delete: Bot não autorizado' }).catch(() => null);
                }
                else if (member.manageable) {
                    await member.roles.set([], 'Sistema Ant-Delete (Canais)').catch(() => null);
                    const durationMs = parseDurationStr(durStr, '5m');
                    await member.timeout(durationMs, '[ANT-DELETE] Tentativa de exclusão em massa de canais').catch(() => null);
                }
                await db.set(`channelDeleteCount_${entry.executor.id}`, 0);
            }
        }
        catch (err) {
            logger.error('Erro no evento channelDelete', err);
        }
    }
});
