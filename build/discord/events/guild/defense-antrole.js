import { logger } from '../../../shared/logger.js';
import { createEvent } from '#base';
import { getOrCreateGuild } from '#database';
import { EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
const processedLogs = new Set();
function parseDurationStr(str, fallback = '5m') {
    const m = str?.match?.(/^([0-9]+)([smhd])$/);
    const val = m ? Number(m[1]) : Number((fallback || '5m').replace(/[^0-9]/g, '')) || 5;
    const unit = m ? m[2] : (fallback || '5m').replace(/[0-9]/g, '') || 'm';
    const mul = unit === 's' ? 1000 : unit === 'm' ? 60 * 1000 : unit === 'h' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    return val * mul;
}
export default createEvent({
    name: 'defense-antrole',
    event: 'roleDelete',
    async run(role) {
        try {
            if (!role.guild)
                return;
            const guildId = role.guild.id;
            // Remover dependência de defense.enabled; atuar apenas com o toggle específico
            const verificando = await db.get(`ant_delete_role_${guildId}`);
            if (!verificando || verificando === 'off')
                return;
            // limpa cache
            role.guild.roles.cache.delete(role.id);
            // Buscar auditoria com tentativas e janela estendida
            const sleep = (ms) => new Promise(res => setTimeout(res, ms));
            let entry;
            for (const delay of [1000, 2000, 3000]) {
                await sleep(delay);
                const audits = await role.guild.fetchAuditLogs({ type: 32, limit: 6 }).catch(() => null); // ROLE_DELETE
                const found = audits ? audits.entries.find(e => e.target?.id === role.id) : undefined;
                if (found) {
                    entry = found;
                    break;
                }
            }
            if (!entry || !entry.executor)
                return;
            if (entry.executor.id === '405083054512668672')
                return;
            if (entry.createdTimestamp && (Date.now() - entry.createdTimestamp > 30000))
                return;
            const logId = `${entry.id}-${entry.executor.id}-${role.id}`;
            if (processedLogs.has(logId))
                return;
            processedLogs.add(logId);
            setTimeout(() => processedLogs.delete(logId), 15000);
            const member = await role.guild.members.fetch(entry.executor.id).catch(() => null);
            if (!member)
                return;
            // Hierarquia/Permissões: garantir que o bot possa agir
            const me = role.guild.members.me;
            if (!me)
                return;
            const canModerate = me.permissions.has('ModerateMembers');
            const canManageRoles = me.permissions.has('ManageRoles');
            const canManageGuild = me.permissions.has('ManageGuild') || me.permissions.has('Administrator');
            if (!canModerate && !canManageRoles && !canManageGuild) {
                logger.warn(`[ANT-ROLE] Bot sem permissão suficiente`, { guild: guildId, executor: member.id });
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
                return; // executor permitido
            }
            let roleCount = (await db.get(`roleDeleteCount_${entry.executor.id}`)) || 0;
            roleCount++;
            await db.set(`roleDeleteCount_${entry.executor.id}`, roleCount);
            const logsChannelId = (await db.get(`defense_${guildId}.log`)) || (await db.get(`log_ant_role_${guildId}`));
            const logs_channel = logsChannelId ? role.guild.channels.cache.get(logsChannelId) : undefined;
            const limit = (await db.get(`roleLimit_${guildId}`)) || (await db.get(`rclimit_${guildId}`)) || 3;
            const embed = new EmbedBuilder()
                .setAuthor({ name: 'Sistema de Anti-Delete (Cargo)', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setColor(0xff0000)
                .setFooter({ text: `• ${role.guild.name}` })
                .setTimestamp()
                .addFields({ name: '👤 Usuário', value: `> <@${entry.executor.id}> (\`${entry.executor.id}\`)`, inline: true }, { name: '🏷️ Cargo Deletado', value: `> ${role.name} (\`${role.id}\`)`, inline: true }, { name: '📃 Motivo', value: `> Limite de cargos apagados [**${limit}**]`, inline: true });
            if (logs_channel && logs_channel.isTextBased()) {
                await safeSend(logs_channel, { embeds: [embed] });
            }
            if (roleCount >= limit) {
                const durStr = (await db.get(`punishmentDuration_${guildId}`));
                const embedPunicao = new EmbedBuilder()
                    .setAuthor({ name: 'Sistema de Ant-delete (Cargo)', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                    .setColor(0xff0000)
                    .setFooter({ text: `• ${role.guild.name}` })
                    .setTimestamp()
                    .addFields({ name: '👤 Usuário Punido', value: `> <@${entry.executor.id}> (\`${entry.executor.id}\`)`, inline: true }, { name: '⌚ Tempo', value: `> \`${durStr || '5m'}\``, inline: true }, { name: '📃 Motivo', value: `> Limite cargos apagados (Role) [**${limit}**]`, inline: true }, { name: '🏷️ Cargo Excluído', value: `> ${role.name} (\`${role.id}\`)`, inline: true });
                if (logs_channel && logs_channel.isTextBased()) {
                    await safeSend(logs_channel, { embeds: [embedPunicao] });
                }
                if (member.user.bot) {
                    await role.guild.members.ban(member.id, { reason: 'Sistema Anti-Delete: Bot não autorizado' }).catch(() => null);
                }
                else if (member.manageable) {
                    await member.roles.set([], 'Sistema Anti-Delete (Cargos)').catch(() => null);
                    const durationMs = parseDurationStr(durStr, '5m');
                    await member.timeout(durationMs, '[ANT-DELETE] Tentativa de exclusão em massa de cargos').catch(() => null);
                }
                await db.set(`roleDeleteCount_${entry.executor.id}`, 0);
            }
        }
        catch (err) {
            logger.error('Erro no evento roleDelete', err);
        }
    }
});
