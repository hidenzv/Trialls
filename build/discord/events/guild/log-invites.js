import { createEvent } from '#base';
import { ChannelType, EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const invitesCache = new Map();
const db = getQuickDB();
async function loadInvites(guild) {
    const invites = await guild.invites.fetch().catch(() => null);
    if (invites) {
        invitesCache.set(guild.id, new Map(invites.map((inv) => [inv.code, inv.uses ?? 0])));
    }
}
export default createEvent({
    name: 'log-invites-member-add',
    event: 'guildMemberAdd',
    async run(member) {
        const channelId = await db.get(`logs_${member.guild.id}.invites`);
        if (!channelId)
            return;
        const canal = member.guild.channels.cache.get(channelId);
        if (!canal || canal.type !== ChannelType.GuildText)
            return;
        if (!invitesCache.has(member.guild.id))
            await loadInvites(member.guild);
        const cachedInvites = invitesCache.get(member.guild.id);
        const newInvites = await member.guild.invites.fetch();
        const inviteUsed = newInvites.find(inv => {
            const prevUses = cachedInvites.get(inv.code) ?? 0;
            const currentUses = inv.uses ?? 0;
            return prevUses < currentUses;
        });
        invitesCache.set(member.guild.id, new Map(newInvites.map(inv => [inv.code, inv.uses ?? 0])));
        const embed = new EmbedBuilder().setTitle('📥 Sistema de convites').setTimestamp();
        if (inviteUsed) {
            embed
                .setColor(0x3498db)
                .addFields({ name: '👤 Usuário', value: `<@${member.id}> \`${member.id}\``, inline: true }, { name: '📨 Convite usado', value: `\`${inviteUsed.code}\``, inline: true }, { name: '👑 Dono do convite', value: inviteUsed.inviter ? `<@${inviteUsed.inviter.id}>` : 'Desconhecido', inline: true }, { name: '🔄 Usos', value: `${inviteUsed.uses ?? 0} / ${inviteUsed.maxUses === 0 ? '∞' : inviteUsed.maxUses}`, inline: true }, { name: '⏳ Expira em', value: (inviteUsed.maxAge ?? 0) === 0 ? 'Nunca' : `<t:${Math.floor(((inviteUsed.createdTimestamp ?? Date.now()) / 1000) + (inviteUsed.maxAge ?? 0))}:R>`, inline: true });
        }
        else {
            embed
                .setColor(0xe67e22)
                .addFields({ name: '👤 Usuário', value: `<@${member.id}> \`${member.id}\``, inline: true }, { name: '🚪 Método', value: 'Entrou **sem convite** (Buscar SERVIDOR ou TAG)', inline: false });
        }
        await safeSend(canal, { embeds: [embed] });
    }
});
