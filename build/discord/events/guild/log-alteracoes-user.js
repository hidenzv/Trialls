import { createEvent } from '#base';
import { EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
export default createEvent({
    name: 'log-alteracoes-user',
    event: 'userUpdate',
    async run(oldUser, newUser) {
        try {
            // este evento é global; precisamos iterar guilds compartilhadas
            const client = newUser.client;
            const mutualGuilds = client.guilds.cache.filter((g) => g.members.cache.has(newUser.id));
            for (const guild of mutualGuilds.values()) {
                const channelId = await db.get(`logs_${guild.id}.alteracoes`);
                const logChannel = channelId ? guild.channels.cache.get(channelId) : null;
                if (!logChannel || !logChannel.isTextBased())
                    continue;
                const usernameChanged = oldUser.username !== newUser.username;
                const avatarChanged = oldUser.avatar !== newUser.avatar;
                if (!usernameChanged && !avatarChanged)
                    continue;
                const embed = new EmbedBuilder()
                    .setAuthor({ name: 'Sistema de alterações (Usuário)', iconURL: guild.iconURL() || undefined })
                    .setColor(0xE5C200)
                    .addFields({ name: 'Usuário', value: `<@${newUser.id}> (${newUser.id})`, inline: true })
                    .setTimestamp(new Date());
                if (usernameChanged) {
                    embed.addFields({ name: 'Nome de usuário', value: `${oldUser.username} → ${newUser.username}` });
                }
                if (avatarChanged) {
                    const before = oldUser.displayAvatarURL({ size: 128 });
                    const after = newUser.displayAvatarURL({ size: 128 });
                    embed.addFields({ name: 'Avatar', value: `[antes](${before}) → [depois](${after})` });
                }
                try {
                    await safeSend(logChannel, { embeds: [embed] });
                }
                catch { }
            }
        }
        catch { }
    }
});
