import adapter from './adapter.js';

// Simple per-key cache with TTL for guild-scoped keys to reduce DB reads.
// Non-opinionated: keys are raw qdb keys used across the codebase (e.g. `antspam_<guildId>`).

const CACHE = new Map(); // key -> { value, expiresAt }
const DEFAULT_TTL = 30 * 1000; // 30s

function now() { return Date.now(); }

export async function cachedGet(key, ttl = DEFAULT_TTL) {
    if (!key) return null;
    const entry = CACHE.get(key);
    if (entry && entry.expiresAt > now()) return entry.value;
    try {
        const v = await adapter.get(key);
        CACHE.set(key, { value: v, expiresAt: now() + ttl });
        return v;
    }
    catch (e) {
        return null;
    }
}

export async function setAndCache(key, value, ttl = DEFAULT_TTL) {
    if (!key) return null;
    try {
        const res = await adapter.set(key, value);
        CACHE.set(key, { value, expiresAt: now() + ttl });
        return res;
    }
    catch (e) {
        // fallback: still update cache so readers see latest
        try { CACHE.set(key, { value, expiresAt: now() + ttl }); } catch (e2) {}
        return null;
    }
}

export function invalidate(key) {
    if (!key) return;
    CACHE.delete(key);
}

export function clearAll() {
    CACHE.clear();
}

export default { cachedGet, setAndCache, invalidate, clearAll };
