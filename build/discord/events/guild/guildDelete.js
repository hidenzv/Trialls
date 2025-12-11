import { createEvent } from '#base';
import { qdb } from '#database';
import { db as mongoDb, mongoEnabled } from '#database';
import { flushOnce, clearByGuildId } from '../../../database/aggregator.js';
async function purgeQuickDB(guildId) {
    // Tickets now stored in Mongo; purge of guild document will remove ticket data.
    const prefixes = [
        'defense_',
        'logs_',
        'roleLimit_',
        'channelLimit_',
        'spamLimit_',
        'punishmentDuration_',
        'whitelist_',
        'age_',
        'commandsLog_',
        'ant_delete_role_',
        'ant_delete_channel_',
        'ant_manual_ban_',
        'antadm_',
        'ant_link_',
        'antspam_',
        'antfake_',
        'rclimit_',
        'log_ant_role_',
        'log_ant_link_',
        'log_ant_channel_',
        'log_ant_spam_',
        'log_ant_puni',
        'log_ant_adm_'
    ];
    for (const p of prefixes) {
        try {
            await qdb.delete(`${p}${guildId}`);
        }
        catch { }
    }
    try {
        await qdb.delete(`guild_${guildId}`);
    }
    catch { }
    // Marriage per-guild keys
    try {
        const idxKey = `marriage_index_${guildId}`;
        const ids = (await qdb.get(idxKey)) || [];
        for (const uid of ids) {
            try {
                await qdb.delete(`casou_2_${guildId}:${uid}`);
            }
            catch { }
            try {
                await qdb.delete(`tempo_1_${guildId}:${uid}`);
            }
            catch { }
            try {
                await qdb.delete(`tempo_1_epoch_${guildId}:${uid}`);
            }
            catch { }
        }
        await qdb.delete(idxKey);
    }
    catch { }
}
async function purgeMongo(guildId) {
    if (!mongoEnabled || !mongoDb.guilds)
        return;
    try {
        const model = mongoDb.guilds;
        await model.deleteOne({ id: guildId });
    }
    catch { }
}
export default createEvent({
    name: 'purge-on-guild-delete',
    event: 'guildDelete',
    async run(guild) {
        const id = guild.id;
        try {
            // Persist any pending aggregated deltas first to avoid data loss.
            await flushOnce();
        }
        catch { }

        // Attempt purge; if a purge succeeds but there were concurrent increments
        // in memory those could be flushed later — clear pending entries for this guild
        // to avoid re-creating data after deletion.
        try {
            await Promise.all([purgeQuickDB(id), purgeMongo(id)]);
        }
        catch { }

        try {
            clearByGuildId(id);
        }
        catch { }
    }
});
