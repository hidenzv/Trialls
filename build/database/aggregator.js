import adapter from './adapter.js';

// Simple in-memory aggregator to batch frequent increments/updates
// Reduces DB read/write pressure by accumulating deltas and flushing periodically.

const db = adapter;
const NUMERIC = new Map(); // key -> number
const OBJECTS = new Map(); // key -> Map(subKey -> number) for leaderboards

const FLUSH_INTERVAL = 5000; // ms

export function bump(key, delta = 1) {
    if (!key) return;
    const cur = NUMERIC.get(key) || 0;
    NUMERIC.set(key, cur + Number(delta || 1));
}

export function bumpObj(key, subKey, delta = 1) {
    if (!key || !subKey) return;
    let m = OBJECTS.get(key);
    if (!m) {
        m = new Map();
        OBJECTS.set(key, m);
    }
    const cur = m.get(subKey) || 0;
    m.set(subKey, cur + Number(delta || 1));
}

// Remove any pending aggregated entries that reference the given guildId.
// This prevents the aggregator from flushing values that would re-create a guild's data
// after we've already purged it from the DB.
export function clearByGuildId(guildId) {
    if (!guildId) return;
    const gid = String(guildId);
    // Numeric keys
    for (const key of Array.from(NUMERIC.keys())) {
        if (key.includes(gid)) NUMERIC.delete(key);
    }
    // Object/map keys
    for (const key of Array.from(OBJECTS.keys())) {
        if (key.includes(gid)) OBJECTS.delete(key);
        else {
            // also remove sub-keys that include the gid (defensive)
            const m = OBJECTS.get(key);
            if (!m) continue;
            for (const subKey of Array.from(m.keys())) {
                if (String(subKey).includes(gid)) m.delete(subKey);
            }
            // if map is empty, remove it entirely
            if (m.size === 0) OBJECTS.delete(key);
        }
    }
}

async function flushNumeric(entries) {
    for (const [key, delta] of entries) {
        try {
            const cur = Number(await db.get(key) || 0);
            await db.set(key, cur + delta);
        }
        catch (e) {
            // swallow per-key errors to avoid losing other updates
        }
    }
}

async function flushObjects(entries) {
    for (const [key, map] of entries) {
        try {
            const existing = (await db.get(key)) || {};
            const merged = Object.assign({}, existing);
            for (const [subKey, delta] of map.entries()) {
                merged[subKey] = (Number(merged[subKey] || 0) + delta);
            }
            await db.set(key, merged);
        }
        catch (e) {
            // ignore individual failures
        }
    }
}

export async function flushOnce() {
    // snapshot and clear
    const numEntries = Array.from(NUMERIC.entries());
    const objEntries = Array.from(OBJECTS.entries()).map(([k, m]) => [k, new Map(m)]);
    NUMERIC.clear();
    OBJECTS.clear();
    await Promise.all([
        flushNumeric(numEntries),
        flushObjects(objEntries)
    ]).catch(() => null);
}

// periodic flush
setInterval(() => {
    // fire and forget
    flushOnce().catch(() => null);
}, FLUSH_INTERVAL);

export default {
    bump, bumpObj, flushOnce
};
