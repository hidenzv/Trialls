import { createEvent } from '#base';
import { qdb } from '#database';
import { ChannelType } from 'discord.js';
import { cachedGet } from '../../../database/guildCache.js';
const db = qdb;
export default createEvent({
    name: 'voice-counter-updater',
    event: 'ready',
    async run(client) {
        try {
            setInterval(async () => {
                try {
                    for (const [guildId, guild] of client.guilds.cache) {
                        const channelCounter = await cachedGet(`countervoice_${guildId}`);
                        if (!channelCounter)
                            continue;
                        const serverId = (await cachedGet(`countervoice_server_${guildId}`)) || guildId;
                        const targetGuild = client.guilds.cache.get(serverId);
                        if (!targetGuild)
                            continue;
                        const channel = guild.channels.cache.get(channelCounter);
                        if (!channel || typeof channel.setName !== 'function')
                            continue;
                        const voiceChannels = targetGuild.channels.cache.filter(c => c.type === ChannelType.GuildVoice);
                        let count = 0;
                        for (const [, vc] of voiceChannels)
                            count += vc.members.size;
                        const emoji = (await cachedGet(`countervoice_emoji_${guildId}`)) || '🤍';
                        await channel.setName(`${emoji}・Total em call: ${count}`).catch(() => null);
                    }
                }
                catch (e) {
                    // console.error('[voice-counter] loop error', e);
                }
            }, 600_000);
        }
        catch (err) {
            console.error('[voice-counter] erro:', err);
        }
    }
});
