import { createEvent } from '#base';
import { EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
export default createEvent({
    name: 'log-member-remove',
    event: 'guildMemberRemove',
    async run(member) {
        try {
            const logs = (await db.get(`logs_${member.guild.id}`)) || {};
            const channelId = logs['entrada_saida'];
            if (!channelId) {
                //console.warn(`[logs] Guild ${member.guild.id}: slot 'entrada_saida' não configurado (remove)`);
                return;
            }
            const target = member.guild.channels.cache.get(channelId);
            if (!target || !target.isTextBased()) {
                //console.warn(`[logs] Guild ${member.guild.id}: canal 'entrada_saida' ${channelId} inválido ou não-texto (remove)`);
                return;
            }
            const me = member.guild.members.me;
            const perms = me && target.permissionsFor(me);
            const canSend = perms?.has(['ViewChannel', 'SendMessages', 'EmbedLinks']);
            if (!canSend) {
                //console.warn(`[logs] Guild ${member.guild.id}: sem acesso para enviar em ${channelId} (remove)`);
                return;
            }
            const embed = new EmbedBuilder()
                .setTitle('🚪 Membro saiu')
                .setDescription(`O usuário ${member.user} (${member.user.tag}) saiu do servidor.`)
                .setColor('#ff0000')
                .setTimestamp();
            await safeSend(target, { embeds: [embed] });
        }
        catch (err) {
            console.error('[log-member-remove] error', err);
        }
    },
});
