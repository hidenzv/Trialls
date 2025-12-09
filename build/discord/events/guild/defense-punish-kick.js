import { createEvent } from '#base';
import { logger } from '../../../shared/logger.js';
import { getOrCreateGuild } from '#database';
import { AuditLogEvent, EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
function parseDurationStr(str, fallback = '5m') {
    const m = str?.match?.(/^([0-9]+)([smhd])$/);
    const val = m ? Number(m[1]) : Number((fallback || '5m').replace(/[^0-9]/g, '')) || 5;
    const unit = m ? m[2] : (fallback || '5m').replace(/[0-9]/g, '') || 'm';
    const mul = unit === 's' ? 1000 : unit === 'm' ? 60 * 1000 : unit === 'h' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    return val * mul;
}
const processed = new Set();
export default createEvent({
    name: 'defense-punish-kick',
    event: 'guildMemberRemove',
    async run(member) {
        try {
            const guild = member.guild;
            if (!guild)
                return;
            const on = await db.get(`ant_manual_ban_${guild.id}`);
            if (on !== 'on')
                return;
            const sleep = (ms) => new Promise(r => setTimeout(r, ms));
            let entry;
            for (const d of [1000, 2000, 3000]) {
                await sleep(d);
                const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 6 }).catch(() => null);
                const found = audits ? audits.entries.find((e) => e.target?.id === member.id) : undefined;
                if (found) {
                    entry = found;
                    break;
                }
            }
            if (!entry || entry.target?.id !== member.id)
                return;
            if (entry.executor?.id === '405083054512668672')
                return;
            const executor = entry.executor?.id ? await guild.members.fetch(entry.executor.id).catch(() => null) : null;
            if (!executor || executor.id === guild.client.user.id)
                return;
            const me = guild.members.me;
            if (!me)
                return;
            const canModerate = me.permissions.has('ModerateMembers');
            const canManageRoles = me.permissions.has('ManageRoles');
            const canBan = me.permissions.has('BanMembers') || me.permissions.has('Administrator');
            if (!canModerate && !canManageRoles && !canBan)
                return;
            const logIdStr = `${entry.id}-${entry.executor?.id}-${entry.target?.id}`;
            if (processed.has(logIdStr))
                return;
            processed.add(logIdStr);
            setTimeout(() => processed.delete(logIdStr), 30000);
            const logId = (await db.get(`defense_${guild.id}.log`)) || (await db.get(`log_ant_puni${guild.id}`));
            const logs = logId ? guild.channels.cache.get(String(logId)) : undefined;
            const durStr = (await db.get(`punishmentDuration_${guild.id}`));
            const embed = new EmbedBuilder()
                .setAuthor({ name: 'Sistema Anti-Kick (Usuário)' })
                .setColor(0xff0000)
                .setFooter({ text: `• ${guild.name}` })
                .setTimestamp()
                .addFields({ name: '👮 Executor do Kick', value: entry.executor ? `> <@${entry.executor.id}> (\`${entry.executor.id}\`)` : '> (não identificado)' }, { name: '🙍 Usuário Expulso', value: `> ${member.user?.tag ?? '(sem tag)'} (\`${member.id}\`)` }, { name: '📃 Motivo', value: '> Expulsão não autorizada pelo bot.' }, { name: '⌚ Punição', value: `> Timeout \`${durStr || '5m'}\``, inline: true });
            if (logs && logs.isTextBased())
                await safeSend(logs, { embeds: [embed] }).catch(() => null);
            try {
                const doc = await getOrCreateGuild(guild.id);
                const allowed = (doc?.defense?.allowedUsers ?? []);
                if (executor && allowed.includes(executor.id))
                    return;
            }
            catch { }
            if (executor?.user.bot) {
                await guild.members.ban(executor.id, { reason: 'Sistema Anti-Kick: Bot não autorizado' }).catch(() => null);
            }
            else if (executor?.manageable) {
                await executor.roles.set([], 'Sistema Anti-Kick Manual').catch(() => null);
                await executor.timeout(parseDurationStr(durStr, '5m'), 'Sistema Anti-Kick Manual: Expulsão não autorizada').catch(() => null);
            }
        }
        catch (err) {
            logger.error('Erro no evento guildMemberRemove', err);
        }
    }
});
