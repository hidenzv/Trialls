#!/usr/bin/env node
import fs from 'fs';
import path from 'path';

const DUMP = path.resolve(process.cwd(), 'tmp', 'quickdb_dump.json');
const OUT_DIR = path.resolve(process.cwd(), 'export');

function tryParseJson(s) {
    if (s === null || typeof s === 'undefined') return null;
    // some entries are quoted JSON like '\"on\"' or numbers as strings
    try {
        return JSON.parse(s);
    }
    catch {
        // fallback: return original string
        return s;
    }
}

function parseGuildKey(key) {
    const s = String(key);
    const m = s.match(/^(.*)_([0-9]{15,20})(?:\.(.+))?$/);
    if (!m) return null;
    return { prefix: m[1], guildId: m[2], path: m[3] };
}

function ensureDir(d) {
    if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
}

async function main() {
    if (!fs.existsSync(DUMP)) {
        console.error('quickdb dump not found at', DUMP);
        process.exit(1);
    }
    const raw = fs.readFileSync(DUMP, 'utf8');
    const data = JSON.parse(raw);
    const rows = (data.tables && data.tables.json && data.tables.json.rows) || [];

    const guilds = new Map();
    const kv = [];

    for (const r of rows) {
        const key = r.ID;
        const valRaw = r.json;
        const val = tryParseJson(valRaw);
        const parsed = parseGuildKey(key);
        if (!parsed) {
            // not guild-specific, store in kv
            kv.push({ key, value: val });
            continue;
        }
        const gid = parsed.guildId;
        if (!guilds.has(gid)) guilds.set(gid, { id: gid });
        const doc = guilds.get(gid);
        const p = parsed.prefix;
        // map known prefixes
        if (p === 'logs') {
            if (!doc.channels) doc.channels = {};
            if (parsed.path) {
                doc.channels[parsed.path] = val;
            }
            else {
                if (typeof val === 'object') Object.assign(doc.channels, val);
                else doc.channels = val;
            }
            continue;
        }
        if (p === 'defense') { doc.defense = val; continue; }
        if (p === 'autorole') { doc.autorole = val; continue; }
        if (p === 'counters') { doc.counters = val; continue; }
        if (p.startsWith('tickets')) {
            if (!doc.tickets) doc.tickets = {};
            const sub = p.replace(/^tickets_?/, '');
            if (sub === 'functions') doc.tickets.functions = val;
            else if (sub === 'panel') doc.tickets.panel = val;
            else if (sub === 'logs') doc.tickets.logs = val;
            else doc.tickets.counter = val;
            continue;
        }
        if (p === 'guild') {
            // whole guild object stored
            if (typeof val === 'object') Object.assign(doc, val);
            continue;
        }
        // numeric counters like roleLimit_, channelLimit_, spamLimit_, punishmentDuration_
        if (['roleLimit','channelLimit','spamLimit','punishmentDuration','minAge','antspam','ant_link','ant_delete_role','ant_delete_channel','ant_manual_ban','antadm','antfake'].includes(p)) {
            // place some under defense or top-level
            if (!doc.defense) doc.defense = {};
            // prefer known numeric ones
            if (p === 'roleLimit' || p === 'channelLimit' || p === 'spamLimit' || p === 'punishmentDuration' || p === 'minAge') {
                doc.defense[p] = val;
            }
            else {
                // store as simple flag under doc[p]
                doc[p] = val;
            }
            continue;
        }
        // fallback: set top-level prefix -> value
        doc[p] = val;
    }

    ensureDir(OUT_DIR);
    const guildsArr = Array.from(guilds.values());
    fs.writeFileSync(path.join(OUT_DIR, 'guilds.json'), JSON.stringify(guildsArr, null, 2), 'utf8');
    fs.writeFileSync(path.join(OUT_DIR, 'kv.json'), JSON.stringify(kv, null, 2), 'utf8');

    console.log('Exported', guildsArr.length, 'guild docs to', path.join(OUT_DIR, 'guilds.json'));
    console.log('Exported', kv.length, 'kv entries to', path.join(OUT_DIR, 'kv.json'));
}

main().catch(e => {
    console.error(e);
    process.exit(1);
});
