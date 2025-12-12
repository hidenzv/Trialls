import mongoose from 'mongoose';
import dotenv from 'dotenv';
import path from 'path';

// load .env from project root (script lives in ./scripts)
dotenv.config({ path: path.resolve(process.cwd(), '.env') });

const GUILD = process.argv[2];
if (!GUILD) {
  console.error('Usage: node scripts/checkGuild.js <GUILD_ID>');
  process.exit(2);
}

(async () => {
  const MONGO_URI = process.env.MONGO_URI;
  const DATABASE_NAME = process.env.DATABASE_NAME || 'database';
  if (!MONGO_URI) {
    console.error('MONGO_URI not set in environment (.env).');
    process.exit(2);
  }
  try {
    await mongoose.connect(MONGO_URI, { dbName: DATABASE_NAME });
  }
  catch (e) {
    console.error('Failed to connect to Mongo:', e && e.message ? e.message : String(e));
    process.exit(3);
  }
  try {
    const doc = await mongoose.connection.collection('guilds').findOne({ id: GUILD });
    console.log(JSON.stringify(doc, null, 2));
  }
  catch (e) {
    console.error('Query failed:', e && e.message ? e.message : String(e));
  }
  await mongoose.disconnect();
})();
