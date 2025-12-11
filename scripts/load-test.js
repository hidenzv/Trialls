#!/usr/bin/env node
import { argv, env } from 'process';

function parseArgs() {
    const out = {};
    for (let i = 2; i < argv.length; i++) {
        const v = argv[i];
        if (!v) continue;
        if (v.startsWith('--')) {
            const parts = v.slice(2).split('=');
            out[parts[0]] = parts[1] ?? true;
        }
    }
    return out;
}

const args = parseArgs();
const GUILDS = Number(args.guilds ?? process.env.LOAD_GUILDS ?? 150);
const RPS = Number(args.rps ?? process.env.LOAD_RPS ?? 50); // total ops per second
const DURATION = Number(args.duration ?? process.env.LOAD_DURATION ?? 15); // seconds
const MODE = (args.mode ?? process.env.LOAD_MODE ?? 'mixed'); // read|write|mixed|counters|realistic
const CONCURRENCY = Number(args.concurrency ?? 50);
const BULK = Boolean(args.bulk || args.batch);
const BULK_FLUSH = Number(args.bulkFlush ?? 100);
const BULK_INTERVAL_MS = Number(args.bulkInterval ?? 1000);

console.log(`Load test: guilds=${GUILDS} rps=${RPS} duration=${DURATION}s mode=${MODE}`);

// lazy import of project database adapter (direct adapter import to avoid env/init circular imports)
let qdb;
let mongoCollection = null;
let mongoose = null;
try {
    // Allow passing MONGO_URI via arg
    if (args.mongo)
        process.env.MONGO_URI = args.mongo;
    // import adapter directly (uses in-memory fallback when mongoose not connected)
    const mod = await import('../build/database/adapter.js');
    qdb = mod.default;
    // If user passed a Mongo URI, connect directly for atomic ops / bulk
    if (process.env.MONGO_URI) {
        mongoose = await import('mongoose');
        try {
            await mongoose.connect(process.env.MONGO_URI, { dbName: process.env.DATABASE_NAME ?? undefined });
            mongoCollection = mongoose.connection.db.collection('guilds');
            console.log('Load-test: connected to Mongo and using native collection for bulk ops');
        }
        catch (e) {
            console.warn('Load-test: could not connect to Mongo, falling back to adapter memory behavior');
            mongoCollection = null;
        }
    }
}
catch (e) {
    console.error('Failed to import database adapter or mongoose:', e.message || e);
    process.exit(1);
}

function randomSnowflake() {
    // produce a 18-digit-ish pseudo id
    return String(Math.floor(1e17 + Math.random() * 8e17));
}

// prepare guild ids
const guilds = Array.from({ length: GUILDS }, () => randomSnowflake());

const stats = {
    total: 0,
    reads: 0,
    writes: 0,
    errors: 0,
    latencies: []
};

// realistic profile defaults (percent weights)
const PROFILE = {
    read_config: Number(args.w_read ?? 40),
    write_small: Number(args.w_write ?? 20),
    counter_inc: Number(args.w_counter ?? 25),
    ticket_create: Number(args.w_ticket_create ?? 10),
    ticket_close: Number(args.w_ticket_close ?? 5)
};

function weightedPick(profile) {
    const entries = Object.entries(profile);
    const total = entries.reduce((s, [, v]) => s + Number(v), 0);
    const r = Math.random() * total;
    let acc = 0;
    for (const [k, v] of entries) {
        acc += Number(v);
        if (r <= acc) return k;
    }
    return entries[0][0];
}

const pendingBulk = [];
let lastBulkFlush = Date.now();

async function flushBulkIfNeeded(force = false) {
    if (!BULK) return;
    const now = Date.now();
    if (!force && pendingBulk.length === 0) return;
    if (!force && pendingBulk.length < BULK_FLUSH && (now - lastBulkFlush) < BULK_INTERVAL_MS) return;
    if (mongoCollection && pendingBulk.length > 0) {
        const ops = pendingBulk.splice(0, pendingBulk.length);
        try {
            await mongoCollection.bulkWrite(ops, { ordered: false });
        }
        catch (e) {
            console.warn('bulkWrite failed:', e.message || e);
            stats.errors += ops.length;
        }
    }
    else {
        // fallback: apply operations sequentially via adapter (non-atomic)
        while (pendingBulk.length > 0) {
            const op = pendingBulk.shift();
            try {
                if (op.updateOne && op.updateOne.filter && op.updateOne.update) {
                    const gid = op.updateOne.filter.id;
                    // perform simple get/increment/set
                    const cur = await qdb.get(`tickets_${gid}.ticketsCounter`) ?? 0;
                    const inc = (op.updateOne.update.$inc && op.updateOne.update.$inc.ticketsCounter) || 1;
                    await qdb.set(`tickets_${gid}.ticketsCounter`, (Number(cur) || 0) + inc);
                }
            }
            catch (e) {
                stats.errors++;
            }
        }
    }
    lastBulkFlush = Date.now();
}

async function doOp() {
    const gid = guilds[Math.floor(Math.random() * guilds.length)];
    let opType;
    if (MODE === 'mixed') opType = (Math.random() < 0.5 ? 'read' : 'write');
    else if (MODE === 'realistic') opType = weightedPick(PROFILE);
    else opType = MODE;
    const keyBase = (Math.random() < 0.5) ? `logs_${gid}` : `defense_${gid}`;
    const start = Date.now();
    try {
        if (opType === 'read' || opType === 'read_config') {
            // read config-like keys
            const k = opType === 'read_config' ? `logs_${gid}` : keyBase;
            await qdb.get(k);
            stats.reads++;
        }
        else if (opType === 'counter_inc' || opType === 'counters') {
            // simulate a counter increment on guild document
            if (mongoCollection) {
                const updateOp = { updateOne: { filter: { id: gid }, update: { $inc: { ticketsCounter: 1 } }, upsert: true } };
                if (BULK) {
                    pendingBulk.push(updateOp);
                    if (pendingBulk.length >= BULK_FLUSH) await flushBulkIfNeeded(true);
                }
                else {
                    await mongoCollection.updateOne({ id: gid }, { $inc: { ticketsCounter: 1 } }, { upsert: true });
                }
                stats.writes++;
            }
            else {
                // fallback: non-atomic increment via adapter
                const cur = await qdb.get(`tickets_${gid}.ticketsCounter`);
                const next = (Number(cur) || 0) + 1;
                await qdb.set(`tickets_${gid}.ticketsCounter`, next);
                stats.writes++;
            }
        }
        else {
            // other writes: simulate small config writes or ticket ops
            if (opType === 'write' || opType === 'write_small') {
                await qdb.set(`${keyBase}.test_load`, { t: Date.now(), n: Math.random() });
                stats.writes++;
            }
            else if (opType === 'ticket_create' || opType === 'ticket_close') {
                // ticket_create: increment ticketsCounter and push a placeholder to ticketsFunctions
                if (mongoCollection) {
                    if (opType === 'ticket_create') {
                        const op = { updateOne: { filter: { id: gid }, update: { $inc: { ticketsCounter: 1 }, $push: { ticketsFunctions: { id: String(Date.now()), created: new Date() } } }, upsert: true } };
                        if (BULK) pendingBulk.push(op);
                        else await mongoCollection.updateOne({ id: gid }, { $inc: { ticketsCounter: 1 }, $push: { ticketsFunctions: { id: String(Date.now()), created: new Date() } } }, { upsert: true });
                    }
                    else {
                        // ticket_close: pop or pull one (non-deterministic)
                        if (!BULK) await mongoCollection.updateOne({ id: gid }, { $pop: { ticketsFunctions: 1 } });
                        else pendingBulk.push({ updateOne: { filter: { id: gid }, update: { $pop: { ticketsFunctions: 1 } }, upsert: false } });
                    }
                    stats.writes++;
                }
                else {
                    // fallback via adapter: non-atomic operations
                    if (opType === 'ticket_create') {
                        const cur = await qdb.get(`tickets_${gid}.ticketsCounter`) ?? 0;
                        await qdb.set(`tickets_${gid}.ticketsCounter`, (Number(cur) || 0) + 1);
                        // ticketsFunctions stored under ticketsFunctions key
                        const tf = await qdb.get(`tickets_functions_${gid}`) ?? [];
                        tf.push({ id: String(Date.now()), created: new Date() });
                        await qdb.set(`tickets_functions_${gid}`, tf);
                    }
                    else {
                        const tf = await qdb.get(`tickets_functions_${gid}`) ?? [];
                        tf.pop();
                        await qdb.set(`tickets_functions_${gid}`, tf);
                    }
                    stats.writes++;
                }
            }
            else {
                // default small write
                await qdb.set(`${keyBase}.test_load`, { t: Date.now(), n: Math.random() });
                stats.writes++;
            }
        }
    }
    catch (e) {
        stats.errors++;
    }
    const dur = Date.now() - start;
    stats.latencies.push(dur);
    stats.total++;
    // periodic bulk flush by time
    if (BULK && (Date.now() - lastBulkFlush) >= BULK_INTERVAL_MS) await flushBulkIfNeeded();
}

async function workerLoop(stopAt) {
    while (Date.now() < stopAt) {
        await doOp();
    }
}

async function run() {
    const stopAt = Date.now() + DURATION * 1000;
    const intervalMs = Math.max(1, Math.floor(1000 / (RPS || 1)));
    // We'll spawn a limited number of concurrent loops that each perform ops at the configured interval
    const workers = Math.max(1, Math.min(CONCURRENCY, Math.ceil(RPS / 2)));
    console.log(`Starting ${workers} workers, target ~${RPS} ops/s, interval ${intervalMs}ms`);

    const proms = [];
    for (let i = 0; i < workers; i++) {
        proms.push((async () => {
            while (Date.now() < stopAt) {
                const now = Date.now();
                await doOp();
                const elapsed = Date.now() - now;
                // sleep to pace
                const wait = Math.max(0, intervalMs - elapsed);
                await new Promise(r => setTimeout(r, wait));
            }
        })());
    }

    await Promise.all(proms);

    // summary
    const avg = stats.latencies.reduce((a, b) => a + b, 0) / (stats.latencies.length || 1);
    console.log('--- Load test summary ---');
    console.log(`Duration: ${DURATION}s`);
    console.log(`Total ops: ${stats.total}`);
    console.log(`Reads: ${stats.reads} Writes: ${stats.writes} Errors: ${stats.errors}`);
    console.log(`Avg latency (ms): ${avg.toFixed(2)}`);
    stats.latencies.sort((a, b) => a - b);
    console.log(`p50: ${stats.latencies[Math.floor(stats.latencies.length * 0.5)] ?? 0}ms`);
    console.log(`p90: ${stats.latencies[Math.floor(stats.latencies.length * 0.9)] ?? 0}ms`);
    console.log(`p99: ${stats.latencies[Math.floor(stats.latencies.length * 0.99)] ?? 0}ms`);
}

run().catch(e => {
    console.error('Load test failed:', e);
    process.exit(1);
});
