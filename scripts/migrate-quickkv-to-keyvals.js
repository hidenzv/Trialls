import mongoose from 'mongoose';
import { env } from '#env';

async function ensureConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!env.MONGO_URI) throw new Error('MONGO_URI not defined');
  await mongoose.connect(env.MONGO_URI, { dbName: env.DATABASE_NAME || 'database' });
}

async function run() {
  await ensureConnection();
  const quick = mongoose.connection.collection('quick_kv');
  const keyvals = mongoose.connection.collection('keyvals');
  const backup = mongoose.connection.collection('kv_migration_backup');
  let countQuick = 0;
  try {
    countQuick = await quick.countDocuments();
  } catch (e) {
    console.log('No quick_kv collection found or error:', e.message);
    process.exit(0);
  }
  console.log('quick_kv documents:', countQuick);
  if (countQuick === 0) return process.exit(0);
  console.log('Fetching quick_kv docs...');
  const docs = await quick.find({}).toArray();
  console.log('Fetched docs count:', docs.length);
  let moved = 0;
  let failed = 0;
  for (const doc of docs) {
    console.log('Processing doc key:', doc && doc.key);
    try {
      const key = doc.key;
      const value = doc.value;
      const existing = await keyvals.findOne({ key });
      if (existing) {
        await backup.insertOne({ originalCollection: 'quick_kv', key, value, note: 'skipped, exists in keyvals', at: new Date() });
        await quick.deleteOne({ _id: doc._id });
        continue;
      }
      await keyvals.insertOne({ key, value });
      await backup.insertOne({ originalCollection: 'quick_kv', key, value, migratedTo: 'keyvals', at: new Date() });
      await quick.deleteOne({ _id: doc._id });
      moved++;
    } catch (e) {
      failed++;
      console.error('Failed migrating key', doc && doc.key, e && e.message);
      try {
        await backup.insertOne({ originalCollection: 'quick_kv', doc, error: e.message, at: new Date() });
      } catch (ee) {
        console.error('Failed to backup failed doc', ee && ee.message);
      }
      // continue with next
    }
  }
  console.log(`Moved ${moved} entries from quick_kv to keyvals, failed: ${failed}`);
  process.exit(0);
}

run().catch(e=>{console.error(e); process.exit(2);});
