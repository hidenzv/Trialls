import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { logger } from '../shared/logger.js';

// fallback alerting: write a rate-limited warning to console and append to tmp file
const FALLBACK_LOG = path.resolve(process.cwd(), 'tmp', 'mongo_fallback.log');
const FALLBACK_STORE = path.resolve(process.cwd(), 'tmp', 'mongo_fallback_store.json');
let _lastFallbackAt = 0;
function alertFallback(reason, details) {
    try {
        const now = Date.now();
        // rate-limit: once per minute
        if (now - _lastFallbackAt < 60000)
            return;
        _lastFallbackAt = now;
        const record = {
            ts: new Date().toISOString(),
            reason: String(reason),
            details: details || null
        };
        const line = JSON.stringify(record) + '\n';
        try {
            // ensure tmp dir exists
            const dir = path.dirname(FALLBACK_LOG);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
            fs.appendFileSync(FALLBACK_LOG, line, { encoding: 'utf8' });
        }
        catch (e) {
            // ignore file errors
        }
        logger.warn('[mongo-fallback]', record.ts, record.reason, record.details ? JSON.stringify(record.details) : '');
        if (typeof process !== 'undefined' && typeof process.emit === 'function') {
            try { process.emit('mongoFallback', record); }
            catch (e) { }
        }
    }
    catch (e) {
        // swallow
    }
}
// lightweight local helpers to replace lodash.get / lodash.set (avoid prototype-pollution dependency)
function safeGet(obj, path) {
    if (!obj || !path) return undefined;
    const parts = String(path).split('.');
    let cur = obj;
    for (const p of parts) {
        if (cur == null) return undefined;
        if (Object.prototype.hasOwnProperty.call(cur, p)) cur = cur[p];
        else return undefined;
    }
    return cur;
}

function safeSet(obj, path, value) {
    if (!path) return;
    const parts = String(path).split('.');
    let cur = obj;
    for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        if (i === parts.length - 1) {
            cur[p] = value;
        }
        else {
            if (cur[p] == null || typeof cur[p] !== 'object') cur[p] = {};
            cur = cur[p];
        }
    }
}

// in-memory fallback store used when Mongo is not available or an operation fails
const memoryStore = new Map();
// try to hydrate memoryStore from disk (durable fallback). If the file
// does not exist, create an empty store file so subsequent writes succeed
// even when running under environments like OneDrive where directories
// may be missing or permissioned differently.
try {
    const dir = path.dirname(FALLBACK_STORE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    if (!fs.existsSync(FALLBACK_STORE)) {
        try { fs.writeFileSync(FALLBACK_STORE, '{}', { encoding: 'utf8' }); } catch (e) { logger.warn('[mongo-fallback] could not create fallback store file', e && e.message ? e.message : String(e)); }
    }
    const raw = fs.readFileSync(FALLBACK_STORE, { encoding: 'utf8' });
    try {
        const obj = JSON.parse(raw || '{}');
        if (obj && typeof obj === 'object') {
            for (const k of Object.keys(obj)) {
                memoryStore.set(k, obj[k]);
            }
        }
    }
    catch (e) {
        // ignore parse errors but log for visibility
        logger.warn('[mongo-fallback] failed to parse fallback store', e && e.message ? e.message : String(e));
    }
}
catch (e) {
    // ignore file system errors but surface a warning
    try { logger.warn('[mongo-fallback] fs bootstrap failed', e && e.message ? e.message : String(e)); } catch (e2) { }
}
async function memGet(key) {
    if (!memoryStore.has(key)) return null;
    return memoryStore.get(key);
}
async function memSet(key, value) {
    memoryStore.set(key, value);
    // persist to disk (best-effort)
    try {
        const obj = {};
        for (const [k, v] of memoryStore.entries()) obj[k] = v;
        const dir = path.dirname(FALLBACK_STORE);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        // safe stringify with replacer to avoid non-serializable values
        const safeStringify = (o) => JSON.stringify(o, (k, v) => {
            if (typeof v === 'bigint') return v.toString();
            if (typeof v === 'function') return v.toString();
            return v;
        });
        // atomic write: write to temp file then rename
        const tmpFile = FALLBACK_STORE + '.tmp';
        fs.writeFileSync(tmpFile, safeStringify(obj), { encoding: 'utf8' });
        try { fs.renameSync(tmpFile, FALLBACK_STORE); } catch (e) { fs.writeFileSync(FALLBACK_STORE, safeStringify(obj), { encoding: 'utf8' }); }
    }
    catch (e) {
        try { logger.warn('[mongo-fallback] failed to persist store', e && e.message ? e.message : String(e)); } catch (e2) { }
    }
    return value;
}
async function memDelete(key) {
    memoryStore.delete(key);
    try {
        const obj = {};
        for (const [k, v] of memoryStore.entries()) obj[k] = v;
        const safeStringify = (o) => JSON.stringify(o, (k, v) => {
            if (typeof v === 'bigint') return v.toString();
            if (typeof v === 'function') return v.toString();
            return v;
        });
        const tmpFile = FALLBACK_STORE + '.tmp';
        fs.writeFileSync(tmpFile, safeStringify(obj), { encoding: 'utf8' });
        try { fs.renameSync(tmpFile, FALLBACK_STORE); } catch (e) { fs.writeFileSync(FALLBACK_STORE, safeStringify(obj), { encoding: 'utf8' }); }
    }
    catch (e) {
        try { logger.warn('[mongo-fallback] failed to persist store on delete', e && e.message ? e.message : String(e)); } catch (e2) { }
    }
    return true;
}
async function memAll() {
    const arr = [];
    for (const [k, v] of memoryStore.entries()) arr.push({ id: k, value: v });
    return arr;
}

function hasMongo() {
    try {
        return !!mongoose?.models?.kv && !!mongoose?.models?.guild;
    }
    catch {
        return false;
    }
}

function parseGuildKey(key) {
    // Match last underscore followed by a Discord snowflake (15-20 digits)
    // Examples:
    //  - logs_123456789012345678
    //  - tickets_functions_123456789012345678
    //  - defense_123456789012345678.log
    const s = String(key);
    const m = s.match(/^(.*)_([0-9]{15,20})(?:\.(.+))?$/);
    if (!m)
        return null;
    const prefix = m[1];
    const guildId = m[2];
    const path = m[3];
    return { prefix, guildId, path };
}

async function getFromGuildDoc(guildId, path) {
    const Model = mongoose.models.guild;
    const doc = await Model.findOne({ id: guildId }).lean().exec();
    if (!doc)
        return undefined;
    if (!path)
        return doc;
    // try direct path on doc
        const direct = safeGet(doc, path);
    if (typeof direct !== 'undefined')
        return direct;
    // fallback common mappings
    // e.g. key `defense_<id>.log` should map to doc.channels.logs
    if (path === 'log' || path === 'logs') {
        if (doc.channels && typeof doc.channels.logs !== 'undefined')
            return doc.channels.logs;
        if (doc.log)
            return doc.log;
    }
    // try defense.*
    if (doc.defense) {
        const d = safeGet(doc.defense, path);
        if (typeof d !== 'undefined')
            return d;
    }
    // nothing found
    return undefined;
}

async function setOnGuildDoc(guildId, path, value) {
    const Model = mongoose.models.guild;
    if (!path) {
        // set whole doc fields - only allow merging shallow
        return await Model.findOneAndUpdate({ id: guildId }, { $set: value }, { upsert: true, new: true, setDefaultsOnInsert: true }).exec();
    }
    // if path exists in defense or channels, prefer updating there
    const doc = await Model.findOne({ id: guildId }).exec();
    if (!doc) {
        // create minimal structure
        const obj = {};
        // try to place under defense or channels based on path
        if (path.startsWith('defense') || path === 'log') {
            obj.defense = {};
            if (path === 'log') {
                obj.channels = { logs: value };
                return await Model.findOneAndUpdate({ id: guildId }, { $set: obj }, { upsert: true, new: true }).exec();
            }
            safeSet(obj.defense, path.replace(/^defense\.?/, ''), value);
            return await Model.findOneAndUpdate({ id: guildId }, { $set: obj }, { upsert: true, new: true }).exec();
        }
        // default: set as top-level
        obj[path] = value;
        return await Model.findOneAndUpdate({ id: guildId }, { $set: obj }, { upsert: true, new: true }).exec();
    }
        // prefer known locations
        if (doc.defense && typeof safeGet(doc.defense, path) !== 'undefined') {
            const sub = path;
            const update = { $set: {} };
            update.$set[`defense.${sub}`] = value;
            return await Model.updateOne({ id: guildId }, update).exec();
        }
        if (doc.channels && typeof safeGet(doc.channels, path) !== 'undefined') {
            const sub = path;
            const update = { $set: {} };
            update.$set[`channels.${sub}`] = value;
            return await Model.updateOne({ id: guildId }, update).exec();
        }
    // special-case single 'log' path -> channels.logs
    if (path === 'log' || path === 'logs') {
        return await Model.updateOne({ id: guildId }, { $set: { 'channels.logs': value } }, { upsert: true }).exec();
    }
    // fallback: set top-level or nested path
    const update = { $set: {} };
    update.$set[path] = value;
    return await Model.updateOne({ id: guildId }, update, { upsert: true }).exec();
}

const adapter = {
    async get(key) {
        try {
            if (hasMongo()) {
                // guild-scoped mapping
                const parsed = parseGuildKey(key);
                if (parsed) {
                    const Model = mongoose.models.guild;
                    // Try to read guild document
                    const doc = await Model.findOne({ id: parsed.guildId }).lean().exec();
                    if (doc) {
                        // Known prefix mappings
                        if (parsed.prefix === 'logs') {
                            // support dot-paths: logs_<id>.alteracoes => doc.channels.alteracoes
                            if (parsed.path) {
                                if (doc.channels)
                                        return safeGet(doc.channels, parsed.path);
                            }
                            // fallback: return whole channels object
                            if (doc.channels)
                                return doc.channels;
                        }
                        if (parsed.prefix === 'defense') {
                            if (parsed.path) {
                                    return safeGet(doc, `defense.${parsed.path}`);
                            }
                            if (doc.defense)
                                return doc.defense;
                        }
                        if (parsed.prefix === 'autorole') {
                            if (parsed.path) {
                                    return safeGet(doc, `autorole.${parsed.path}`);
                            }
                            if (doc.autorole)
                                return doc.autorole;
                        }
                        if (parsed.prefix === 'counters') {
                            if (parsed.path) {
                                    return safeGet(doc, `counters.${parsed.path}`);
                            }
                            if (doc.counters)
                                return doc.counters;
                        }
                        if (parsed.prefix.startsWith('tickets')) {
                            // tickets_functions, tickets_panel, tickets_logs, tickets_counter
                            const sub = parsed.prefix.replace(/^tickets_?/, '');
                            if (doc.tickets) {
                                if (sub === 'functions' && doc.tickets.functions)
                                    return doc.tickets.functions;
                                if (sub === 'panel' && doc.tickets.panel)
                                    return doc.tickets.panel;
                                if (sub === 'logs' && doc.tickets.logs)
                                    return doc.tickets.logs;
                                if ((sub === 'counter' || sub === 'counter' /* fallback */) && doc.tickets.counter)
                                    return doc.tickets.counter;
                            }
                        }
                        // fallback: if path is provided, try that path (and special cases)
                        if (parsed.path) {
                            // special-case logs_modal: map to guild.logs_modal.path
                            if (parsed.prefix === 'logs_modal') {
                                    return safeGet(doc, `logs_modal.${parsed.path}`);
                            }
                            const val = await getFromGuildDoc(parsed.guildId, parsed.path);
                            if (typeof val !== 'undefined')
                                return val;
                        }
                        // finally try direct prefix field on doc
                            const direct = safeGet(doc, parsed.prefix);
                        if (typeof direct !== 'undefined')
                            return direct;
                    }
                }
                    const Model = mongoose.models.kv;
                        const doc = await Model.findOne({ key }).lean().exec();
                        return doc ? doc.value : null;
            }
                    // no mongo available, warn and fallback to in-memory store
                    alertFallback('no-mongo-get', { key });
                    return await memGet(key);
        }
                catch (e) {
                    alertFallback('get-error', { key, err: e && e.message ? e.message : String(e) });
                    return await memGet(key);
                }
    },
    async set(key, value) {
        try {
            if (hasMongo()) {
                const parsed = parseGuildKey(key);
                logger.debug('[adapter] set called', { key, parsed: !!parsed });
                if (parsed) {
                    // prefer writing into guild document for known prefixes
                    const Model = mongoose.models.guild;
                    const doc = await Model.findOne({ id: parsed.guildId }).exec();
                    try {
                        logger.debug('[adapter] parsed set', { prefix: parsed.prefix, guildId: parsed.guildId, path: parsed.path, value });
                        if (parsed.prefix === 'logs') {
                            if (parsed.path) {
                                await Model.updateOne({ id: parsed.guildId }, { $set: { [`channels.${parsed.path}`]: value } }, { upsert: true }).exec();
                                logger.debug('[adapter] updated guilds.channels via updateOne', { guildId: parsed.guildId, path: parsed.path, value });
                                return value;
                            }
                            await Model.findOneAndUpdate({ id: parsed.guildId }, { $set: { id: parsed.guildId, channels: value } }, { upsert: true }).exec();
                            logger.debug('[adapter] findOneAndUpdate channels', { guildId: parsed.guildId });
                            return value;
                        }
                        if (parsed.prefix === 'defense') {
                            if (parsed.path) {
                                await Model.updateOne({ id: parsed.guildId }, { $set: { [`defense.${parsed.path}`]: value } }, { upsert: true }).exec();
                                return value;
                            }
                            await Model.findOneAndUpdate({ id: parsed.guildId }, { $set: { id: parsed.guildId, defense: value } }, { upsert: true }).exec();
                            return value;
                        }
                        if (parsed.prefix === 'autorole') {
                            if (parsed.path) {
                                await Model.updateOne({ id: parsed.guildId }, { $set: { [`autorole.${parsed.path}`]: value } }, { upsert: true }).exec();
                                return value;
                            }
                            await Model.findOneAndUpdate({ id: parsed.guildId }, { $set: { id: parsed.guildId, autorole: value } }, { upsert: true }).exec();
                            return value;
                        }
                        if (parsed.prefix === 'counters') {
                            if (parsed.path) {
                                await Model.updateOne({ id: parsed.guildId }, { $set: { [`counters.${parsed.path}`]: value } }, { upsert: true }).exec();
                                logger.debug('[adapter] updated guilds.counters via updateOne', { guildId: parsed.guildId, path: parsed.path, value });
                                return value;
                            }
                            await Model.findOneAndUpdate({ id: parsed.guildId }, { $set: { id: parsed.guildId, counters: value } }, { upsert: true }).exec();
                            logger.debug('[adapter] findOneAndUpdate counters', { guildId: parsed.guildId });
                            return value;
                        }
                        if (parsed.prefix === 'logs_modal') {
                            if (parsed.path) {
                                await Model.updateOne({ id: parsed.guildId }, { $set: { [`logs_modal.${parsed.path}`]: value } }, { upsert: true }).exec();
                                return value;
                            }
                            await Model.findOneAndUpdate({ id: parsed.guildId }, { $set: { id: parsed.guildId, logs_modal: value } }, { upsert: true }).exec();
                            return value;
                        }
                        if (parsed.prefix.startsWith('tickets')) {
                            const sub = parsed.prefix.replace(/^tickets_?/, '');
                            const setObj = { id: parsed.guildId };
                            setObj.tickets = doc && doc.tickets ? doc.tickets : {};
                            if (sub === 'functions') setObj.tickets.functions = value;
                            else if (sub === 'panel') setObj.tickets.panel = value;
                            else if (sub === 'logs') setObj.tickets.logs = value;
                            else setObj.tickets.counter = value;
                            await Model.findOneAndUpdate({ id: parsed.guildId }, { $set: setObj }, { upsert: true }).exec();
                            return value;
                        }
                        // generic: try to set path or prefix
                        logger.debug('[adapter] generic setOnGuildDoc', { guildId: parsed.guildId, key: parsed.path ?? parsed.prefix, value });
                        await setOnGuildDoc(parsed.guildId, parsed.path ?? parsed.prefix, value);
                        logger.debug('[adapter] setOnGuildDoc completed', { guildId: parsed.guildId });
                        return value;
                    }
                    catch (e) {
                        // continue to kv fallback
                        logger.warn('[adapter] parsed branch failed, falling back to kv', { key, err: e && e.message ? e.message : String(e) });
                    }
                }
                const Model = mongoose.models.kv;
                logger.debug('[adapter] writing to kv model', { key });
                const doc = await Model.findOneAndUpdate({ key }, { value }, { upsert: true, new: true });
                logger.debug('[adapter] kv write result', { key, value: doc ? doc.value : null });
                return doc.value;
            }
            // no mongo available, warn and fallback to in-memory store
            alertFallback('no-mongo-set', { key });
            return await memSet(key, value);
        }
        catch (e) {
            alertFallback('set-error', { key, err: e && e.message ? e.message : String(e) });
            return await memSet(key, value);
        }
    },
    async delete(key) {
        try {
            if (hasMongo()) {
                const parsed = parseGuildKey(key);
                if (parsed) {
                    const Model = mongoose.models.guild;
                    try {
                        if (parsed.prefix === 'logs') {
                            if (parsed.path) {
                                const update = {};
                                update[`channels.${parsed.path}`] = "";
                                await Model.updateOne({ id: parsed.guildId }, { $unset: update }).exec();
                                return true;
                            }
                            await Model.updateOne({ id: parsed.guildId }, { $unset: { channels: "" } }).exec();
                            return true;
                        }
                        if (parsed.prefix === 'defense') {
                            await Model.updateOne({ id: parsed.guildId }, { $unset: { defense: "" } }).exec();
                            return true;
                        }
                        if (parsed.prefix === 'autorole') {
                            await Model.updateOne({ id: parsed.guildId }, { $unset: { autorole: "" } }).exec();
                            return true;
                        }
                        if (parsed.prefix === 'counters') {
                            await Model.updateOne({ id: parsed.guildId }, { $unset: { counters: "" } }).exec();
                            return true;
                        }
                        if (parsed.prefix.startsWith('tickets')) {
                            const sub = parsed.prefix.replace(/^tickets_?/, '');
                            const update = {};
                            update[`tickets.${sub}`] = "";
                            await Model.updateOne({ id: parsed.guildId }, { $unset: update }).exec();
                            return true;
                        }
                        if (parsed.prefix === 'logs_modal') {
                            if (parsed.path) {
                                const update = {};
                                update[`logs_modal.${parsed.path}`] = "";
                                await Model.updateOne({ id: parsed.guildId }, { $unset: update }).exec();
                                return true;
                            }
                            await Model.updateOne({ id: parsed.guildId }, { $unset: { logs_modal: "" } }).exec();
                            return true;
                        }
                        // generic: set path to null
                        await setOnGuildDoc(parsed.guildId, parsed.path ?? parsed.prefix, null);
                        return true;
                    }
                    catch (e) {
                        // continue to kv delete
                    }
                }
                const Model = mongoose.models.kv;
                await Model.deleteOne({ key });
                return true;
            }
            // no mongo available, warn and fallback to in-memory store
            alertFallback('no-mongo-delete', { key });
            return await memDelete(key);
        }
        catch (e) {
            alertFallback('delete-error', { key, err: e && e.message ? e.message : String(e) });
            return await memDelete(key);
        }
    },
    async all() {
        try {
            if (hasMongo()) {
                const Model = mongoose.models.kv;
                const docs = await Model.find({}).lean().exec();
                return docs.map(d => ({ id: d.key, value: d.value }));
            }
            alertFallback('no-mongo-all');
            return await memAll();
        }
        catch (e) {
            alertFallback('all-error', { err: e && e.message ? e.message : String(e) });
            return await memAll();
        }
    },
    raw() {
        return { memoryStore };
    }
};

export default adapter;
