#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { MongoClient } from 'mongodb';

function readEnvFile() {
    const e = path.resolve(process.cwd(), '.env');
    if (!fs.existsSync(e)) return;
    const txt = fs.readFileSync(e, 'utf8');
    for (const line of txt.split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Za-z0-9_]+)=(?:"([^"]*)"|'([^']*)'|([^#]*))?/);
        if (m) {
            const key = m[1];
            const val = m[2] ?? m[3] ?? (m[4] ? m[4].trim() : '');
            if (val && !process.env[key]) process.env[key] = val;
        }
    }
}

readEnvFile();
const uri = process.env.MONGO_URI;
const dbNameFromEnv = process.env.DATABASE_NAME;
if (!uri) {
    console.error('MONGO_URI not found in environment or .env');
    process.exit(1);
}

const exportDir = path.resolve(process.cwd(), 'export', 'full');
if (!fs.existsSync(exportDir)) {
    console.error('Export folder not found:', exportDir);
    process.exit(1);
}

function listJsonFiles() {
    return fs.readdirSync(exportDir).filter(f => f.endsWith('.json')).map(f => path.join(exportDir, f));
}

async function backupDb(client, dbName, backupName) {
    console.log(`Creating backup DB '${backupName}' from '${dbName}'`);
    const src = client.db(dbName);
    const dst = client.db(backupName);
    const cols = await src.listCollections().toArray();
    for (const c of cols) {
        const name = c.name;
        const docs = await src.collection(name).find({}).toArray();
        if (docs.length === 0) continue;
        await dst.collection(name).deleteMany({}).catch(() => {});
        // insert in batches
        const batchSize = 1000;
        for (let i = 0; i < docs.length; i += batchSize) {
            const chunk = docs.slice(i, i + batchSize);
            await dst.collection(name).insertMany(chunk).catch(e => { console.warn('backup insertMany warning', e && e.message); });
        }
        console.log(`Backed up ${docs.length} docs from ${name}`);
    }
}

function chooseKeyField(doc) {
    if (!doc || typeof doc !== 'object') return null;
    // Prefer application-level keys to avoid touching Mongo immutable _id
    if (doc.id) return 'id';
    if (doc.key) return 'key';
    // avoid using _id as primary upsert key unless nothing else exists
    if (doc._id) return '_id';
    return null;
}

async function importFile(client, dbName, file) {
    const name = path.basename(file, '.json');
    const coll = client.db(dbName).collection(name);
    const raw = fs.readFileSync(file, 'utf8');
    let docs;
    try { docs = JSON.parse(raw); }
    catch (e) { console.error('Failed to parse', file, e.message); return; }
    if (!Array.isArray(docs)) { console.warn('File does not contain array:', file); return; }
    console.log(`Importing ${docs.length} docs into ${dbName}.${name}`);
    const ops = [];
    for (const doc of docs) {
        const key = chooseKeyField(doc) || null;
        let filter;
        if (key === '_id') {
            filter = { _id: doc._id };
        } else if (key) {
            filter = { [key]: doc[key] };
        } else {
            // fallback: try to match by id property if present
            filter = doc.id ? { id: doc.id } : doc._id ? { _id: doc._id } : null;
        }
        if (filter) {
            // avoid attempting to replace the immutable _id field
            const replacement = Object.assign({}, doc);
            if (Object.prototype.hasOwnProperty.call(replacement, '_id')) delete replacement._id;
            ops.push({ replaceOne: { filter, replacement, upsert: true } });
        }
        else {
            ops.push({ insertOne: { document: doc } });
        }
        if (ops.length >= 500) {
            await coll.bulkWrite(ops, { ordered: false }).catch(e => console.error('bulkWrite error', e.message));
            ops.length = 0;
        }
    }
    if (ops.length > 0) await coll.bulkWrite(ops, { ordered: false }).catch(e => console.error('bulkWrite error', e.message));
}

async function main() {
    const client = new MongoClient(uri);
    await client.connect();
    try {
        const adminDb = client.db().admin();
        const info = await adminDb.serverStatus().catch(() => null);
        const targetDbName = dbNameFromEnv || client.db().databaseName || 'test';
        console.log('Target DB name:', targetDbName);
        const now = new Date();
        const ts = `${now.getFullYear()}${String(now.getMonth()+1).padStart(2,'0')}${String(now.getDate()).padStart(2,'0')}${String(now.getHours()).padStart(2,'0')}${String(now.getMinutes()).padStart(2,'0')}${String(now.getSeconds()).padStart(2,'0')}`;
        let backupName = `${targetDbName}_backup_${ts}`;
        if (backupName.length > 38) backupName = backupName.slice(0, 38);
        // create backup
        await backupDb(client, targetDbName, backupName);
        // import files
        const files = listJsonFiles();
        for (const f of files) {
            await importFile(client, targetDbName, f);
        }
        console.log('Import complete. Backup DB:', backupName);
    }
    finally {
        await client.close();
    }
}

main().catch(e => { console.error('Import failed:', e && e.message); process.exit(1); });
