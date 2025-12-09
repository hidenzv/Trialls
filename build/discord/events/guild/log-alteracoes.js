import { createEvent } from '#base';
import { AuditLogEvent, EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
// (removido) função de diff de permissões — mantida no arquivo de roleUpdate
export default createEvent({
    name: 'log-alteracoes',
    event: 'guildMemberUpdate',
    async run(oldMember, newMember) {
        const guild = newMember.guild;
        const channelId = await db.get(`logs_${guild.id}.alteracoes`);
        if (!channelId) {
            //console.warn(`[logs] Guild ${guild.id}: slot 'alteracoes' não configurado (memberUpdate)`);
            return;
        }
        const logChannel = guild.channels.cache.get(channelId);
        if (!logChannel || !logChannel.isTextBased()) {
            //console.warn(`[logs] Guild ${guild.id}: canal 'alteracoes' ${channelId} inválido ou não-texto (memberUpdate)`);
            return;
        }
        const changedNickname = oldMember.nickname !== newMember.nickname;
        const oldRoles = oldMember.roles.cache;
        const newRoles = newMember.roles.cache;
        const addedRoles = newRoles.filter(r => !oldRoles.has(r.id));
        const removedRoles = oldRoles.filter(r => !newRoles.has(r.id));
        if (!changedNickname && addedRoles.size === 0 && removedRoles.size === 0)
            return;
        const embed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de alterações (Membro)', iconURL: guild.iconURL() || undefined })
            .setColor(0xE5C200)
            .addFields({ name: 'Membro', value: `${newMember} (${newMember.id})`, inline: true })
            .setTimestamp(new Date());
        if (changedNickname) {
            const before = oldMember.nickname ?? oldMember.user.username;
            const after = newMember.nickname ?? newMember.user.username;
            embed.addFields({ name: 'Apelido', value: `${before} → ${after}` });
        }
        if (addedRoles.size > 0) {
            embed.addFields({ name: 'Cargos adicionados', value: addedRoles.map(r => `<@&${r.id}> \`${r.name}\``).join(', ') });
        }
        if (removedRoles.size > 0) {
            embed.addFields({ name: 'Cargos removidos', value: removedRoles.map(r => `<@&${r.id}> \`${r.name}\``).join(', ') });
        }
        try {
            const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 1 });
            const entry = logs.entries.first();
            if (entry && entry.target?.id === newMember.id) {
                embed.addFields({ name: 'Alterado por', value: `<@${entry.executor?.id}> (${entry.executor?.id})`, inline: true });
            }
        }
        catch { }
        try {
            await safeSend(logChannel, { embeds: [embed] });
        }
        catch { }
    }
});
