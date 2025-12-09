import mongoose from 'mongoose';
import { env } from '#env';

function parseArgs() {
  const args = process.argv.slice(2);
  const out = { dryRun: false, limit: 0, restoreTo: 'original' };
  for (const a of args) {
    if (a === '--dry-run') out.dryRun = true;
    if (a.startsWith('--limit=')) out.limit = Number(a.split('=')[1]) || 0;
    if (a.startsWith('--restore-to=')) out.restoreTo = a.split('=')[1];
  }
  return out;
}

async function ensureConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!env.MONGO_URI) throw new Error('MONGO_URI not defined');
  await mongoose.connect(env.MONGO_URI, { dbName: env.DATABASE_NAME || 'database' });
}

async function run() {
  const opts = parseArgs();
  console.log('Rollback script options:', opts);
  await ensureConnection();

  const backup = mongoose.connection.collection('kv_migration_backup');
  const keyvals = mongoose.connection.collection('keyvals');
  const quick = mongoose.connection.collection('quick_kv');

  const total = await backup.countDocuments();
  console.log('backup entries in kv_migration_backup:', total);
  if (total === 0) return process.exit(0);

  const q = backup.find({}).sort({ at: 1 });
  if (opts.limit > 0) q.limit(opts.limit);
  console.log('about to fetch backup docs cursor to array...');
  let docs = [];
  try {
    docs = await q.toArray();
  } catch (e) {
    console.error('failed fetching backup docs:', e && e.message);
    return process.exit(3);
  }
  console.log('fetched backup docs count:', docs.length);

  let restored = 0;
  let skipped = 0;
  let failed = 0;

  for (let i = 0; i < docs.length; i++) {
    const b = docs[i];
    const keyDbg = b.key ?? (b.doc && b.doc.key) ?? '<no-key>';
    console.log(`processing ${i + 1}/${docs.length} key:`, keyDbg);
    // determine target
    let target = null;
    if (opts.restoreTo && opts.restoreTo !== 'original') {
      target = opts.restoreTo; // 'keyvals' or 'quick_kv'
    } else if (b.migratedTo) {
      target = b.migratedTo; // likely 'keyvals'
    } else if (b.originalCollection) {
      target = b.originalCollection;
    } else {
      target = 'keyvals';
    }

    // choose data to restore
    const key = b.key ?? (b.doc && b.doc.key);
    const value = b.value ?? (b.doc && b.doc.value);

    try {
      if (opts.dryRun) {
        console.log('[dry] would restore key:', key, '->', target);
        restored++;
        continue;
      }

      if (target === 'keyvals') {
        if (!key) {
          console.warn('no key present for backup id, skipping', b._id);
          skipped++;
          continue;
        }
        const exists = await keyvals.findOne({ key });
        if (exists) {
          skipped++;
          await backup.updateOne({ _id: b._id }, { $set: { restoredAt: new Date(), note: 'skipped exists in keyvals' } });
          continue;
        }
        await keyvals.insertOne({ key, value });
        await backup.updateOne({ _id: b._id }, { $set: { restoredAt: new Date(), restoredTo: 'keyvals' } });
        restored++;
      } else if (target === 'quick_kv') {
        // try to restore raw doc if exists
        if (b.doc && Object.keys(b.doc).length > 0) {
          const docToInsert = { ...b.doc };
          delete docToInsert._id;
          await quick.insertOne(docToInsert);
          await backup.updateOne({ _id: b._id }, { $set: { restoredAt: new Date(), restoredTo: 'quick_kv' } });
          restored++;
        } else if (key) {
          const exists = await quick.findOne({ key });
          if (exists) {
            skipped++;
            await backup.updateOne({ _id: b._id }, { $set: { restoredAt: new Date(), note: 'skipped exists in quick_kv' } });
            continue;
          }
          await quick.insertOne({ key, value });
          await backup.updateOne({ _id: b._id }, { $set: { restoredAt: new Date(), restoredTo: 'quick_kv' } });
          restored++;
        } else {
          skipped++;
        }
      } else {
        // unknown target: default to keyvals
        if (!key) { skipped++; continue; }
        const exists = await keyvals.findOne({ key });
        if (exists) { skipped++; await backup.updateOne({ _id: b._id }, { $set: { restoredAt: new Date(), note: 'skipped exists in keyvals' } }); continue; }
        await keyvals.insertOne({ key, value });
        await backup.updateOne({ _id: b._id }, { $set: { restoredAt: new Date(), restoredTo: 'keyvals (fallback)' } });
        restored++;
      }
    } catch (e) {
      failed++;
      console.error('failed restoring backup id', b._id, e && e.message);
      try { await backup.updateOne({ _id: b._id }, { $set: { restoreError: e.message } }); } catch (ee) { console.error('failed updating backup with error', ee && ee.message); }
    }
  }

  console.log('Summary: attempted:', docs.length, 'restored:', restored, 'skipped:', skipped, 'failed:', failed);
  process.exit(0);
}

run().catch(e => { console.error(e); process.exit(2); });
