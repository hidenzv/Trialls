import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
const MONGO_URI = process.env.MONGO_URI;
const DATABASE_NAME = process.env.DATABASE_NAME || 'database';
if (!MONGO_URI) {
  console.error('MONGO_URI not set in .env');
  process.exit(2);
}
(async () => {
  try {
    await mongoose.connect(MONGO_URI, { dbName: DATABASE_NAME });
  }
  catch (e) {
    console.error('Failed to connect to Mongo:', e && e.message ? e.message : String(e));
    process.exit(3);
  }
  const kv = mongoose.connection.collection('kv');
  const guilds = mongoose.connection.collection('guilds');
  let migrated = 0;
  // helper to process pattern
  async function processPattern(regex, destField) {
    const cursor = kv.find({ key: { $regex: regex } });
    while (await cursor.hasNext()) {
      const doc = await cursor.next();
      try {
        const m = doc.key.match(/_(\d{15,20})$/);
        if (!m) continue;
        const gid = m[1];
        const value = doc.value;
        if (!value) continue;
        const id = String(value).trim().match(/(\d{17,19})/)?.[1] || String(value).trim();
        if (!id) continue;
        const update = { $set: {} };
        update.$set[`counters.${destField}`] = id;
        // also write raw if appropriate
        if (destField === 'member') update.$set['counters.member_raw'] = doc.value;
        if (destField === 'voice') update.$set['counters.voice_raw'] = doc.value;
        await guilds.updateOne({ id: gid }, update, { upsert: true });
        migrated++;
        console.log('Migrated', doc.key, '->', `guilds.${gid}.counters.${destField} = ${id}`);
      }
      catch (e) { console.error('error migrating', doc.key, e && e.message ? e.message : String(e)); }
    }
  }
  await processPattern('^membercounter_\\d+$', 'member');
  await processPattern('^countervoice_\\d+$', 'voice');
  // emojis
  async function processEmojiPattern(regex, destField) {
    const cursor = kv.find({ key: { $regex: regex } });
    while (await cursor.hasNext()) {
      const doc = await cursor.next();
      try {
        const m = doc.key.match(/_(\d{15,20})$/);
        if (!m) continue;
        const gid = m[1];
        const value = doc.value;
        if (!value) continue;
        const update = { $set: {} };
        update.$set[`counters.${destField}_emoji_raw`] = value;
        await guilds.updateOne({ id: gid }, update, { upsert: true });
        migrated++;
        console.log('Migrated emoji', doc.key, '->', `guilds.${gid}.counters.${destField}_emoji_raw = ${value}`);
      }
      catch (e) { console.error('error migrating', doc.key, e && e.message ? e.message : String(e)); }
    }
  }
  await processEmojiPattern('^membercounter_emoji_\\d+$', 'member');
  await processEmojiPattern('^countervoice_emoji_\\d+$', 'voice');

  console.log('Done. Migrated:', migrated);
  await mongoose.disconnect();
  process.exit(0);
})();
