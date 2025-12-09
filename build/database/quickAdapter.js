import mongoose from 'mongoose';
import { guildSchema } from './schemas/guild.js';
import { ticketSchema } from './schemas/ticket.js';
import { memberSchema } from './schemas/member.js';
import { env } from '#env';

let _singleton;

function ensureConnection() {
    if (mongoose.connection.readyState === 1)
        return Promise.resolve();
    if (!env.MONGO_URI) {
        return Promise.reject(new Error('MONGO_URI not defined'));
    }
    return mongoose.connect(env.MONGO_URI, { dbName: env.DATABASE_NAME || 'database' });
}

function createModels() {
    const models = {};
    try {
        models.Guild = mongoose.models.guild || mongoose.model('guild', guildSchema, 'guilds');
    }
    catch (e) {
        models.Guild = mongoose.model('guild', guildSchema, 'guilds');
    }
    try {
        models.Member = mongoose.models.member || mongoose.model('member', memberSchema, 'members');
    }
    catch {
        models.Member = mongoose.model('member', memberSchema, 'members');
    }
    try {
        models.Ticket = mongoose.models.ticket || mongoose.model('ticket', ticketSchema, 'tickets');
    }
    catch {
        models.Ticket = mongoose.model('ticket', ticketSchema, 'tickets');
    }
    // key-value collection (only `keyvals` — legacy `quick_kv` removed after migration)
    const kvSchema = new mongoose.Schema({ key: String, value: mongoose.Schema.Types.Mixed }, { strict: false });
    models.KV = mongoose.models.keyvals || mongoose.model('keyvals', kvSchema, 'keyvals');
    return models;
}

function normalizeGuildDoc(doc) {
    if (!doc)
        return null;
    const obj = typeof doc.toObject === 'function' ? doc.toObject() : doc;
    return obj;
}

function createAdapter() {
    const adapter = {
        async get(key) {
            await ensureConnection();
            const models = createModels();
            // logs_{guildId} or logs_{guildId}.field
            const m = key.match(/^logs_(\d+)(?:\.(.+))?$/);
            if (m) {
                const guildId = m[1];
                const sub = m[2];
                const doc = await models.Guild.findOne({ id: guildId }).lean().exec();
                if (!doc)
                    return sub ? undefined : {};
                if (sub) {
                    return (doc.channels && doc.channels[sub]) || undefined;
                }
                return doc.channels || {};
            }
            // logs_modal_{guildId}
            const mm = key.match(/^logs_modal_(\d+)(?:\.(.+))?$/);
            if (mm) {
                const guildId = mm[1];
                const sub = mm[2];
                const doc = await models.Guild.findOne({ id: guildId }).lean().exec();
                const modal = (doc && doc.logs_modal) || {};
                if (sub)
                    return modal[sub];
                return modal;
            }
            // guild_{id}
            const g = key.match(/^guild_(\d+)$/);
            if (g) {
                const guildId = g[1];
                const doc = await models.Guild.findOne({ id: guildId }).lean().exec();
                if (!doc)
                    return null;
                return normalizeGuildDoc(doc);
            }

            // fallback to keyvals collection only
            const kv = await models.KV.findOne({ key }).lean().exec();
            return kv ? kv.value : undefined;
        },
        async set(key, value) {
            await ensureConnection();
            const models = createModels();
            // handle nested set like 'logs_<id>.<field>'
            const m = key.match(/^logs_(\d+)\.(.+)$/);
            if (m) {
                const guildId = m[1];
                const field = m[2];
                const update = { $set: {} };
                update.$set[`channels.${field}`] = value;
                await models.Guild.findOneAndUpdate({ id: guildId }, update, { upsert: true }).exec();
                return value;
            }
            const mm = key.match(/^logs_(\d+)$/);
            if (mm && typeof value === 'object') {
                const guildId = mm[1];
                await models.Guild.findOneAndUpdate({ id: guildId }, { $set: { channels: value } }, { upsert: true }).exec();
                return value;
            }
            const md = key.match(/^logs_modal_(\d+)\.(.+)$/);
            if (md) {
                const guildId = md[1];
                const field = md[2];
                const update = { $set: {} };
                update.$set[`logs_modal.${field}`] = value;
                await models.Guild.findOneAndUpdate({ id: guildId }, update, { upsert: true }).exec();
                return value;
            }
            const mg = key.match(/^logs_modal_(\d+)$/);
            if (mg && typeof value === 'object') {
                const guildId = mg[1];
                await models.Guild.findOneAndUpdate({ id: guildId }, { $set: { logs_modal: value } }, { upsert: true }).exec();
                return value;
            }
            const gg = key.match(/^guild_(\d+)\.(.+)$/);
            if (gg) {
                const guildId = gg[1];
                const fieldPath = gg[2];
                const update = { $set: {} };
                update.$set[fieldPath] = value;
                await models.Guild.findOneAndUpdate({ id: guildId }, update, { upsert: true }).exec();
                return value;
            }
            const gOnly = key.match(/^guild_(\d+)$/);
            if (gOnly && typeof value === 'object') {
                const guildId = gOnly[1];
                await models.Guild.findOneAndUpdate({ id: guildId }, { $set: value }, { upsert: true }).exec();
                return value;
            }

            // persist to `keyvals`
            await models.KV.findOneAndUpdate({ key }, { $set: { value } }, { upsert: true }).exec();
            return value;
        },
        async delete(key) {
            await ensureConnection();
            const models = createModels();
            const m = key.match(/^logs_(\d+)\.(.+)$/);
            if (m) {
                const guildId = m[1];
                const field = m[2];
                const update = { $unset: {} };
                update.$unset[`channels.${field}`] = "";
                await models.Guild.findOneAndUpdate({ id: guildId }, update).exec();
                return true;
            }
            // generic delete from KV collection
            await models.KV.deleteOne({ key }).exec();
            return true;
        },
        // retorna [{ id, value }]
        async all() {
            await ensureConnection();
            const models = createModels();
            const kvs = await models.KV.find({}).lean().exec();
            const resMap = new Map();
            for (const k of kvs)
                resMap.set(k.key, k.value);
            // (legacy `quick_kv` removed; results contain only `keyvals`)
            const res = Array.from(resMap.entries()).map(([id, value]) => ({ id, value }));
            // incluir guilds como guild_<id>
            const guilds = await models.Guild.find({}).lean().exec();
            for (const g of guilds) {
                res.push({ id: `guild_${g.id}`, value: g });
            }
            return res;
        }
    };
    return adapter;
}

export function getQuickDB() {
    if (!_singleton)
        _singleton = createAdapter();
    return _singleton;
}

export default getQuickDB();
