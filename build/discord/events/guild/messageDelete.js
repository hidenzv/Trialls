import { createEvent } from '#base';
import { EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
export default createEvent({
    name: 'log-message-delete',
    event: 'messageDelete',
    async run(message) {
        try {
            if (!message || !message.guild)
                return;
            if (message.author?.bot)
                return;
            const guildId = message.guild?.id;
            if (!guildId)
                return;
            const logs = (await db.get(`logs_${guildId}`)) || {};
            const channelId = logs['mensagens'] || logs['apagado'];
            if (!channelId) {
                //console.warn(`[logs] Guild ${guildId}: slot 'mensagens' não configurado (delete)`);
                return;
            }
            const target = message.guild.channels.cache.get(channelId);
            if (!target || !target.isTextBased()) {
                //console.warn(`[logs] Guild ${guildId}: canal 'mensagens' ${channelId} inválido ou não-texto (delete)`);
                return;
            }
            const botName = message.client?.user?.username ?? 'Logger';
            const botIcon = message.client?.user?.displayAvatarURL?.() ?? undefined;
            const embed = new EmbedBuilder()
                .setTitle('🗑️ Mensagem excluída')
                .setColor('#ff0000')
                .addFields({ name: 'Autor da mensagem', value: `${message.author ? `${message.author}` : 'Usuário desconhecido'}\n${message.author?.tag ?? ''}`, inline: false }, { name: 'ID do autor', value: `${message.author?.id ?? '—'}`, inline: true }, { name: 'Canal', value: `${message.channel}`, inline: true })
                .setDescription(message.content ? `\`\`\`${message.content}\`\`\`` : '> (sem texto)')
                .setTimestamp()
                .setFooter({ text: botName, iconURL: botIcon });
            if (message.attachments.size > 0) {
                const first = message.attachments.first();
                if (first?.proxyURL)
                    embed.setImage(first.proxyURL);
            }
            await safeSend(target, { embeds: [embed] });
        }
        catch (err) {
            console.error('[log-message-delete] error', err);
        }
    },
});
