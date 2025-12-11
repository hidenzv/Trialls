import dotenv from 'dotenv';
import { MongoClient } from 'mongodb';

dotenv.config();
const uri = process.env.MONGO_URI;
const dbName = process.env.DATABASE_NAME || 'TriallsDB';

if (!uri) {
  console.error('MONGO_URI não encontrado no .env');
  process.exit(2);
}

try {
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  const db = client.db(dbName);
  await db.command({ ping: 1 });
  console.log('OK: conectado em', dbName);
  await client.close();
  process.exit(0);
}
catch (err) {
  console.error('Erro de conexão:', err.message || err);
  process.exit(1);
}
