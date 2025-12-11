#!/usr/bin/env node
import { MongoClient } from 'mongodb';
import fs from 'fs';
import path from 'path';

function parseArgs() {
    const out = {};
    for (let i = 2; i < process.argv.length; i++) {
        const v = process.argv[i];
        if (!v) continue;
        if (v.startsWith('--')) {
            const parts = v.slice(2).split('=');
            out[parts[0]] = parts[1] ?? true;
        }
    }
    return out;
}

const args = parseArgs();
const uri = args.mongo || process.env.MONGO_URI;
if (!uri) {
    console.error('Usage: set MONGO_URI or pass --mongo="mongodb://..."');
    process.exit(1);
}

const outDir = path.resolve(process.cwd(), 'export', 'full');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });

async function run() {
    const client = new MongoClient(uri);
    try {
        await client.connect();
        const db = client.db();
        const cols = await db.listCollections().toArray();
        console.log(`Found ${cols.length} collections`);
        for (const c of cols) {
            const name = c.name;
            console.log('Exporting', name);
            const coll = db.collection(name);
            const docs = await coll.find({}).toArray();
            const outPath = path.join(outDir, `${name}.json`);
            fs.writeFileSync(outPath, JSON.stringify(docs, null, 2), 'utf8');
            console.log(`Wrote ${docs.length} docs to ${outPath}`);
        }
        console.log('Export complete. Files are under', outDir);
    }
    catch (e) {
        console.error('Export failed:', e && e.message ? e.message : e);
        process.exitCode = 1;
    }
    finally {
        await client.close();
    }
}

run();
