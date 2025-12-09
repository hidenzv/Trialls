import { createEvent } from '#base';
import { AuditLogEvent, ChannelType, EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
export default createEvent({
    name: 'log-invite-delete',
    event: 'inviteDelete',
    async run(invite) {
        const guildId = invite.guild?.id;
        if (!guildId)
            return;
        const channelId = await db.get(`logs_${guildId}.invites`);
        if (!channelId)
            return;
        const canal = invite.client.channels.cache.get(channelId);
        if (!canal || canal.type !== ChannelType.GuildText)
            return;
        let executor = 'Desconhecido';
        try {
            const fullGuild = invite.client.guilds.cache.get(guildId);
            if (fullGuild) {
                const fetchedLogs = await fullGuild.fetchAuditLogs({ type: AuditLogEvent.InviteDelete, limit: 1 });
                const deletionLog = fetchedLogs.entries.first();
                if (deletionLog?.executor?.id)
                    executor = deletionLog.executor.id;
            }
        }
        catch (e) {
            console.log('Erro ao buscar audit log de convite:', e);
        }
        const embed = new EmbedBuilder()
            .setTitle('📥 Sistema de convites')
            .setColor(0xe74c3c)
            .addFields({ name: '📨 Código', value: `\`${invite.code}\``, inline: true }, { name: '🗑️ Deletado por', value: `<@${executor}> \`${executor}\``, inline: true })
            .setTimestamp();
        await safeSend(canal, { embeds: [embed] });
    }
});
