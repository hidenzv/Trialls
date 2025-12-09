import { createEvent } from '#base';
import ms from 'ms';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
export default createEvent({
    name: 'member-join-defense',
    event: 'guildMemberAdd',
    async run(member) {
        const guild = member.guild;
        const key = `defense_${guild.id}`;
        const conf = (await db.get(key)) || {};
        if (!conf.enabled)
            return;
        const minAgeStr = conf.minAge ?? '152d';
        const minAgeMs = ms(minAgeStr);
        if (!minAgeMs || Number.isNaN(minAgeMs))
            return;
        const accountAgeMs = Date.now() - member.user.createdTimestamp;
        if (accountAgeMs >= minAgeMs)
            return;
        const logChannelId = conf.log;
        const reason = `Defesa ativa: conta abaixo de ${minAgeStr}`;
        // Apenas logar por segurança; ação punitiva pode ser adicionada depois
        if (logChannelId) {
            const channel = guild.channels.cache.get(logChannelId);
            if (channel && channel.isTextBased()) {
                const ageHuman = ms(accountAgeMs, { long: true });
                await safeSend(channel, {
                    content: `⚠️ ${member} bloqueado pela defesa. Idade da conta: ${ageHuman} (< ${minAgeStr}).`
                });
            }
        }
        // Opcional: tentar expulsar membro
        try {
            await member.kick(reason);
        }
        catch {
            // ignorar erros de permissão
        }
    }
});
