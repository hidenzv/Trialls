import { createEvent } from '#base';
import { AuditLogEvent, EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
function diffPermissions(oldRole, newRole) {
    const oldPerms = oldRole.permissions.toArray();
    const newPerms = newRole.permissions.toArray();
    const removed = oldPerms.filter(p => !newPerms.includes(p));
    const added = newPerms.filter(p => !oldPerms.includes(p));
    return { removed, added };
}
export default createEvent({
    name: 'log-alteracoes-role',
    event: 'roleUpdate',
    async run(oldRole, newRole) {
        const guild = newRole.guild;
        const channelId = await db.get(`logs_${guild.id}.alteracoes`);
        const logChannel = channelId ? guild.channels.cache.get(channelId) : null;
        if (!logChannel || !logChannel.isTextBased())
            return;
        const { removed, added } = diffPermissions(oldRole, newRole);
        const nameChanged = oldRole.name !== newRole.name;
        const colorChanged = oldRole.color !== newRole.color;
        const iconChanged = (oldRole.icon !== newRole.icon);
        if (!nameChanged && !colorChanged && !iconChanged && removed.length === 0 && added.length === 0)
            return;
        const embed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de alterações (Cargo)', iconURL: guild.iconURL() || undefined })
            .setColor(nameChanged || colorChanged || iconChanged ? 0xE5C200 : (removed.length ? 0xFF0000 : 0x00AA00))
            .addFields({ name: 'Cargo', value: `<@&${newRole.id}> \`${newRole.name}\`` })
            .setTimestamp(new Date());
        if (nameChanged)
            embed.addFields({ name: 'Nome', value: `${oldRole.name} → ${newRole.name}` });
        if (colorChanged)
            embed.addFields({ name: 'Cor', value: `#${oldRole.color.toString(16).padStart(6, '0')} → #${newRole.color.toString(16).padStart(6, '0')}` });
        if (iconChanged)
            embed.addFields({ name: 'Ícone', value: `${oldRole.icon ? '[antes]' : 'nenhum'} → ${newRole.icon ? '[depois]' : 'nenhum'}` });
        if (removed.length)
            embed.addFields({ name: 'Permissões removidas', value: removed.join(', ') });
        if (added.length)
            embed.addFields({ name: 'Permissões concedidas', value: added.join(', ') });
        try {
            const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.RoleUpdate, limit: 1 });
            const entry = logs.entries.first();
            if (entry && entry.target?.id === newRole.id) {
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
