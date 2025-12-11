import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config();
const uri = process.env.MONGO_URI;
const dbName = process.env.DATABASE_NAME || 'TriallsDB';
const argGuild = process.argv[2];

if (!uri) {
  console.error('MONGO_URI não encontrado no .env');
  process.exit(2);
}

const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
try {
  await client.connect();
  const db = client.db(dbName);
  const col = db.collection('guilds');
  const filter = argGuild ? { id: argGuild } : { ticketsPostClaim: { $exists: true } };
  const res = await col.updateMany(filter, { $unset: { ticketsPostClaim: "" } });
  console.log('ticketsPostClaim removidos em', res.modifiedCount, 'document(s)');
  await client.close();
  process.exit(0);
}
catch (err) {
  console.error('Erro:', err.message || err);
  try { await client.close(); } catch (_) { }
  process.exit(1);
}
