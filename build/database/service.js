import { getQuickDB } from "#database/quickAdapter.js";
import { db, mongoEnabled } from "./index.js";
const qdb = getQuickDB();
export async function getOrCreateGuild(guildId) {
    if (mongoEnabled && db.guilds) {
        const model = db.guilds;
        const doc = await model.get(guildId);
        return doc;
    }
    const key = `guild_${guildId}`;
    const stored = (await qdb.get(key)) || {};
    const base = {
        id: guildId,
        channels: stored.channels || {},
        defense: stored.defense || { allowedUsers: [] },
    };
    base.updateOne = async (payload) => {
        if (payload?.$set) {
            // shallow merge dot-paths we use: 'defense.allowedUsers', 'channels.logs'
            for (const [k, v] of Object.entries(payload.$set)) {
                if (k === 'defense.allowedUsers') {
                    base.defense = base.defense || {};
                    base.defense.allowedUsers = Array.isArray(v) ? v : [];
                }
                else if (k === 'channels.logs') {
                    base.channels = base.channels || {};
                    base.channels.logs = String(v);
                }
                else {
                    base[k] = v;
                }
            }
            await qdb.set(key, { channels: base.channels, defense: base.defense });
        }
        return base;
    };
    base.save = async () => {
        await qdb.set(key, { channels: base.channels, defense: base.defense });
        return base;
    };
    return base;
}
export async function setGuildLogChannel(guildId, channelId) {
    if (mongoEnabled && db.guilds) {
        const model = db.guilds;
        const doc = await model.get(guildId);
        doc.channels = doc.channels || {};
        doc.channels.logs = String(channelId);
        await doc.save();
        return doc;
    }
    const key = `guild_${guildId}`;
    const stored = (await qdb.get(key)) || {};
    const next = {
        id: guildId,
        channels: { ...(stored.channels || {}), logs: String(channelId) },
        defense: stored.defense || { allowedUsers: [] },
    };
    await qdb.set(key, { channels: next.channels, defense: next.defense });
    return next;
}
