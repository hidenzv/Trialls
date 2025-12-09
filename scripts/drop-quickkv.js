import mongoose from 'mongoose';
import { env } from '#env';

async function ensureConnection() {
  if (mongoose.connection.readyState === 1) return;
  if (!env.MONGO_URI) throw new Error('MONGO_URI not defined');
  await mongoose.connect(env.MONGO_URI, { dbName: env.DATABASE_NAME || 'database' });
}

async function run() {
  await ensureConnection();
  const collections = await mongoose.connection.db.listCollections().toArray();
  const exists = collections.some(c => c.name === 'quick_kv');
  if (!exists) {
    console.log('Collection `quick_kv` does not exist; nothing to drop.');
    return process.exit(0);
  }
  try {
    await mongoose.connection.db.dropCollection('quick_kv');
    console.log('Dropped collection `quick_kv`.');
  } catch (e) {
    console.error('Failed to drop collection quick_kv:', e && e.message);
    process.exit(2);
  }
  process.exit(0);
}

run().catch(e => { console.error(e); process.exit(3); });
