import { createEvent } from '#base';
import { qdb } from '#database';
import { cachedGet } from '../../../database/guildCache.js';
const db = qdb;
export default createEvent({
    name: 'member-counter-updater',
    event: 'ready',
    async run(client) {
        try {
            setInterval(async () => {
                try {
                    for (const [guildId, guild] of client.guilds.cache) {
                        const channelCounter = await cachedGet(`membercounter_${guildId}`);
                        if (!channelCounter)
                            continue;
                        const serverId = (await cachedGet(`membercounter_server_${guildId}`)) || guildId;
                        const targetGuild = client.guilds.cache.get(serverId);
                        if (!targetGuild)
                            continue;
                        const channel = guild.channels.cache.get(channelCounter);
                        if (!channel || typeof channel.setName !== 'function')
                            continue;
                        const memberCount = targetGuild.memberCount ?? 0;
                        const emoji = (await cachedGet(`membercounter_emoji_${guildId}`)) || '🤍';
                        await channel.setName(`${emoji}・Membros: ${memberCount.toLocaleString()}`).catch(() => null);
                    }
                }
                catch (e) {
                    // evita crash do interval
                    // console.error('[member-counter] loop error', e);
                }
            }, 600_000);
        }
        catch (err) {
            console.error('[member-counter] erro:', err);
        }
    }
});
