import { createEvent } from '#base';
import { ChannelType, EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
export default createEvent({
    name: 'log-invite-create',
    event: 'inviteCreate',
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
        const embed = new EmbedBuilder()
            .setTitle('📥 Sistema de convites')
            .setColor(0x2ecc71)
            .addFields({ name: '👑 Criado por', value: invite.inviter ? `<@${invite.inviter.id}>  \`${invite.inviter.id}\`` : 'Desconhecido', inline: true }, { name: '📨 Código', value: `\`${invite.code}\``, inline: true }, { name: '🔄 Usos máximos', value: (invite.maxUses ?? 0) === 0 ? '∞' : `${invite.maxUses}`, inline: true }, { name: '⏳ Expira em', value: (invite.maxAge ?? 0) === 0 ? 'Nunca' : `<t:${Math.floor(((invite.createdTimestamp ?? Date.now()) / 1000) + (invite.maxAge ?? 0))}:R>`, inline: true })
            .setTimestamp();
        await safeSend(canal, { embeds: [embed] });
    }
});
