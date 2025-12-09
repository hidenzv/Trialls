import { createEvent } from '#base';
import { EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
export default createEvent({
    name: 'log-member-join',
    event: 'guildMemberAdd',
    async run(member) {
        try {
            const db = getQuickDB();
            const logs = (await db.get(`logs_${member.guild.id}`)) || {};
            const channelId = logs['entrada_saida'];
            if (!channelId)
                return;
            const target = member.guild.channels.cache.get(channelId);
            if (!target || !target.isTextBased()) {
                //console.warn(`[logs] Guild ${member.guild.id}: canal 'entrada_saida' ${channelId} inválido ou não-texto (join)`);
                return;
            }
            const embed = new EmbedBuilder()
                .setTitle('👋 Boas-vindas')
                .setDescription(`${member.user} Seja bem-vindo(a)!`)
                .setColor('Green')
                .setAuthor({ name: member.user.tag, iconURL: member.user.displayAvatarURL() })
                .setTimestamp();
            await safeSend(target, { content: `${member.user}`, embeds: [embed] });
        }
        catch (err) {
            console.error('[log-member-join] error', err);
        }
    },
});
