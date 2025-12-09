import { createEvent } from '#base';
import { getQuickDB } from '#database/quickAdapter.js';
const db = getQuickDB();
export default createEvent({
    name: 'member-counter-updater',
    event: 'ready',
    async run(client) {
        try {
            setInterval(async () => {
                try {
                    for (const [guildId, guild] of client.guilds.cache) {
                        const channelCounter = await db.get(`membercounter_${guildId}`);
                        if (!channelCounter)
                            continue;
                        const serverId = (await db.get(`membercounter_server_${guildId}`)) || guildId;
                        const targetGuild = client.guilds.cache.get(serverId);
                        if (!targetGuild)
                            continue;
                        const channel = guild.channels.cache.get(channelCounter);
                        if (!channel || typeof channel.setName !== 'function')
                            continue;
                        const memberCount = targetGuild.memberCount ?? 0;
                        const emoji = (await db.get(`membercounter_emoji_${guildId}`)) || '🤍';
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
