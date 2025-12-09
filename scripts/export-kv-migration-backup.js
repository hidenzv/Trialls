import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';
import { env } from '#env';

async function ensureConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!env.MONGO_URI) throw new Error('MONGO_URI not defined');
  await mongoose.connect(env.MONGO_URI, { dbName: env.DATABASE_NAME || 'database' });
}

function safeStringify(v) {
  try {
    return typeof v === 'string' ? v : JSON.stringify(v);
  } catch (e) {
    return String(v);
  }
}

function toCsvRow(cols) {
  return cols.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',') + '\n';
}

async function run() {
  await ensureConnection();
  const backup = mongoose.connection.collection('kv_migration_backup');
  const total = await backup.countDocuments();
  console.log('kv_migration_backup documents:', total);
  if (total === 0) return process.exit(0);

  const docs = await backup.find({}).sort({ at: 1 }).toArray();

  const outDir = path.join(process.cwd(), 'exports');
  fs.mkdirSync(outDir, { recursive: true });

  const jsonPath = path.join(outDir, 'kv_migration_backup.json');
  fs.writeFileSync(jsonPath, JSON.stringify(docs, null, 2), 'utf8');
  console.log('Wrote', jsonPath);

  const csvPath = path.join(outDir, 'kv_migration_backup.csv');
  const header = ['_id','key','value','originalCollection','migratedTo','at','restoredAt','restoredTo','note','doc'];
  let csv = toCsvRow(header);
  for (const d of docs) {
    const row = [
      d._id?.toString() ?? '',
      d.key ?? '',
      safeStringify(d.value ?? ''),
      d.originalCollection ?? '',
      d.migratedTo ?? '',
      d.at ? (new Date(d.at)).toISOString() : '',
      d.restoredAt ? (new Date(d.restoredAt)).toISOString() : '',
      d.restoredTo ?? '',
      d.note ?? '',
      safeStringify(d.doc ?? '')
    ];
    csv += toCsvRow(row);
  }
  fs.writeFileSync(csvPath, csv, 'utf8');
  console.log('Wrote', csvPath);

  process.exit(0);
}

run().catch(e => { console.error(e); process.exit(2); });
