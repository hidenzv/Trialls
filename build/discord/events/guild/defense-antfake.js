import { createEvent } from '#base';
import { EmbedBuilder } from 'discord.js';
import ms from 'ms';
import { QuickDB } from 'quick.db';
import { safeSend } from '../../utils/discordSafe.js';
const db = new QuickDB();
export default createEvent({
    name: 'defense-antfake',
    event: 'guildMemberAdd',
    async run(member) {
        const guild = member.guild;
        const guildId = guild.id;
        // Atuar apenas com o toggle específico
        const defense = (await db.get(`defense_${guildId}`)) || {};
        const minAgeStr = defense.minAge ?? '152d';
        const minAgeMs = ms(minAgeStr);
        if (!minAgeMs || Number.isNaN(minAgeMs))
            return;
        const createdAt = member.user.createdTimestamp;
        const diff = Date.now() - createdAt;
        const dias = Math.floor(diff / 86400000);
        const antifake = await db.get(`antfake_${guildId}`);
        if (antifake === 'offline') {
            console.debug(`[ANT-FAKE] Toggle offline em guild ${guildId}.`);
            return;
        }
        if (diff < minAgeMs) {
            const logsChannelId = (await db.get(`defense_${guildId}.log`)) || (await db.get(`log_${guildId}`));
            const logs = logsChannelId ? guild.channels.cache.get(logsChannelId) : undefined;
            const embed = new EmbedBuilder()
                .setAuthor({ name: 'Sistema de Conta (Ant-Fake)', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setColor(0xff0000)
                .setFooter({ text: `• ${guild.name}` })
                .setTimestamp()
                .addFields({ name: '👤 Usuário Punido', value: `> ${member.user.tag} (\`${member.id}\`)`, inline: true }, { name: '⌚ Punição', value: '> `Expulsão`', inline: true }, { name: '📃 Motivo', value: '> Filtro de contas (Ant-Fake)', inline: true }, { name: 'Conta criada há:', value: `> \`${dias} dias\``, inline: true });
            if (logs && logs.isTextBased()) {
                await safeSend(logs, { embeds: [embed] });
            }
            try {
                await member.kick('Ant-fake: conta abaixo da idade mínima');
            }
            catch {
                // ignorar falha por permissão
            }
        }
    }
});
