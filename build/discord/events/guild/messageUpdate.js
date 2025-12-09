import { createEvent } from '#base';
import { EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
export default createEvent({
    name: 'log-message-update',
    event: 'messageUpdate',
    async run(oldMessage, newMessage) {
        try {
            const msg = newMessage ?? oldMessage;
            if (!msg || !msg.guild)
                return;
            if (msg.author?.bot)
                return;
            const logs = (await db.get(`logs_${msg.guild.id}`)) || {};
            const channelId = logs['mensagens'] || logs['editado'];
            if (!channelId) {
                //console.warn(`[logs] Guild ${msg.guild.id}: slot 'mensagens' não configurado (update)`);
                return;
            }
            const target = msg.guild.channels.cache.get(channelId);
            if (!target || !target.isTextBased()) {
                //console.warn(`[logs] Guild ${msg.guild.id}: canal 'mensagens' ${channelId} inválido ou não-texto (update)`);
                return;
            }
            const botName = msg.client?.user?.username ?? 'Logger';
            const botIcon = msg.client?.user?.displayAvatarURL?.() ?? undefined;
            const embed = new EmbedBuilder()
                .setTitle('♻️ Mensagem editada')
                .setColor('Yellow')
                .addFields({ name: 'Autor da mensagem', value: `${msg.author ? `${msg.author}` : 'Usuário desconhecido'}\n${msg.author?.tag ?? ''}`, inline: false }, { name: 'ID do autor', value: `${msg.author?.id ?? '—'}`, inline: true }, { name: 'Canal', value: `${msg.channel}`, inline: true })
                .addFields({ name: 'Mensagem antiga', value: oldMessage.content ? `\`\`\`${oldMessage.content}\`\`\`` : '> (sem texto)', inline: false }, { name: 'Mensagem atual', value: newMessage.content ? `\`\`\`${newMessage.content}\`\`\`` : '> (sem texto)', inline: false })
                .setTimestamp()
                .setFooter({ text: botName, iconURL: botIcon });
            await safeSend(target, { embeds: [embed] });
        }
        catch (err) {
            console.error('[log-message-update] error', err);
        }
    },
});
