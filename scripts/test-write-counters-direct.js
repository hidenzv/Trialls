import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config();
const uri = process.env.MONGO_URI;
const dbName = process.env.DATABASE_NAME || 'TriallsDB';
const GUILD = process.argv[2] || '1304192254646288405';

if (!uri) {
  console.error('MONGO_URI not set in environment or .env');
  process.exit(2);
}

async function run() {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await client.connect();
    const db = client.db(dbName);
    const coll = db.collection('guilds');
    const counters = {
      member_raw: '1366915143732301935',
      voice_raw: '1366915160715034704',
      member_emoji_raw: '🖤',
      voice_emoji_raw: '🖤',
      member: '1366915143732301935',
      voice: '1366915160715034704'
    };
    const res = await coll.findOneAndUpdate(
      { id: GUILD },
      { $set: { counters } },
      { upsert: true, returnDocument: 'after' }
    );
    // Some driver versions may return null in `res.value` for upserts — fetch explicitly
    const doc = await coll.findOne({ id: GUILD });
    console.log('Fetched document from DB:', doc);
    if (doc && doc.counters) console.log('counters field:', doc.counters);
  }
  catch (e) {
    console.error('Error:', e && e.message ? e.message : e);
    process.exitCode = 1;
  }
  finally {
    await client.close();
  }
}

run();
