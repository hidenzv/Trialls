import mongoose from 'mongoose';
import { env } from '#env';

const PREFIXES = [
  'defense',
  'logs_modal',
  'logs',
  'autorole',
  'tickets_panel',
  'tickets_functions',
  'tickets_logs'
];

function parseKey(key) {
  const k = String(key || '');
  for (const p of PREFIXES) {
    if (k.startsWith(p + '_')) {
      const gid = k.slice(p.length + 1);
      if (/^\d{5,}$/.test(gid))
        return { prefix: p, gid };
    }
  }
  return null;
}

async function ensureConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!env.MONGO_URI) throw new Error('MONGO_URI not defined');
  await mongoose.connect(env.MONGO_URI, { dbName: env.DATABASE_NAME || 'database' });
}

async function loadKVs() {
  const keyvals = mongoose.connection.collection('keyvals');
  const quickkv = mongoose.connection.collection('quick_kv');
  const res = new Map();
  // read keyvals
  try {
    const cursor = keyvals.find({}, { projection: { key: 1, value: 1 } });
    await cursor.forEach(doc => res.set(doc.key, { value: doc.value, collection: 'keyvals' }));
  }
  catch (e) { /* ignore if collection missing */ }
  // read quick_kv and only set if not present
  try {
    const cursor2 = quickkv.find({}, { projection: { key: 1, value: 1 } });
    await cursor2.forEach(doc => { if (!res.has(doc.key)) res.set(doc.key, { value: doc.value, collection: 'quick_kv' }); });
  }
  catch (e) { /* ignore if missing */ }
  return res; // Map key -> { value, collection }
}

function buildUpdateForGuild(gid, kvMap) {
  const upd = {};
  // defense
  const defKey = `defense_${gid}`;
  if (kvMap.has(defKey)) upd.defense = kvMap.get(defKey).value;
  // logs: could be string (channel id) or object
  const logsKey = `logs_${gid}`;
  if (kvMap.has(logsKey)) {
    const v = kvMap.get(logsKey).value;
    if (typeof v === 'object') upd.channels = { ...(upd.channels || {}), ...v };
    else upd.channels = { ...(upd.channels || {}), logs: v };
  }
  const logsModalKey = `logs_modal_${gid}`;
  if (kvMap.has(logsModalKey)) upd.logs_modal = kvMap.get(logsModalKey).value;
  const autoroleKey = `autorole_${gid}`;
  if (kvMap.has(autoroleKey)) upd.autorole = kvMap.get(autoroleKey).value;
  const tPanel = `tickets_panel_${gid}`;
  if (kvMap.has(tPanel)) upd.ticketsPanel = kvMap.get(tPanel).value;
  const tFuncs = `tickets_functions_${gid}`;
  if (kvMap.has(tFuncs)) upd.ticketsFunctions = kvMap.get(tFuncs).value;
  const tLogs = `tickets_logs_${gid}`;
  if (kvMap.has(tLogs)) upd.ticketsLogs = kvMap.get(tLogs).value;
  return upd;
}

async function migrate(options = {}) {
  await ensureConnection();
  console.log('Connected to MongoDB');
  const kvMap = await loadKVs();
  console.log(`Loaded ${kvMap.size} KV entries`);

  // collect guild ids to migrate
  const guildIds = new Set();
  for (const key of kvMap.keys()) {
    const parsed = parseKey(key);
    if (parsed) guildIds.add(parsed.gid);
  }
  console.log(`Found ${guildIds.size} guild ids with target prefixes`);
  if (guildIds.size === 0) return { migrated: 0 };

  const guildsCol = mongoose.connection.collection('guilds');
  const backupCol = mongoose.connection.collection('kv_migration_backup');

  let migratedCount = 0;

  for (const gid of guildIds) {
    const update = buildUpdateForGuild(gid, kvMap);
    if (Object.keys(update).length === 0) continue;
    console.log(`Migrating guild ${gid} -> update keys: ${Object.keys(update).join(', ')}`);
    if (options.dryRun) {
      console.log('Dry-run: would upsert:', JSON.stringify(update, null, 2));
      migratedCount++;
      continue;
    }
    // upsert into guilds
    await guildsCol.updateOne({ id: gid }, { $set: update }, { upsert: true });
    // backup original KV entries and delete
    for (const prefix of PREFIXES) {
      const key = `${prefix}_${gid}`;
      if (!kvMap.has(key)) continue;
      const rec = kvMap.get(key);
      // insert backup doc
      await backupCol.insertOne({ originalCollection: rec.collection, key, value: rec.value, migratedTo: 'guilds', guildId: gid, migratedAt: new Date() });
      // delete from original collection
      try {
        await mongoose.connection.collection(rec.collection).deleteOne({ key });
      }
      catch (e) { console.warn('Failed to delete original key', key, e.message); }
    }
    migratedCount++;
  }

  return { migrated: migratedCount };
}

async function run() {
  const args = process.argv.slice(2);
  const dryRun = args.includes('--dry-run');
  if (!dryRun) {
    console.log('WARNING: Running real migration. Ensure you have a mongodump backup before proceeding.');
  }
  try {
    const res = await migrate({ dryRun });
    console.log('Migration result:', res);
    process.exit(0);
  }
  catch (e) {
    console.error('Migration failed:', e);
    process.exit(1);
  }
}

run();
