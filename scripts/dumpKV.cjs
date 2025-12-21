const fs = require('fs');
const { MongoClient } = require('mongodb');

async function main() {
  let envRaw = '';
  try { envRaw = fs.readFileSync('.env','utf8'); } catch (e) {}
  const match = (process.env.MONGO_URI) ? process.env.MONGO_URI : (envRaw.match(/MONGO_URI="?(.*)"?/) || [])[1];
  if (!match) {
    console.error('MONGO_URI não encontrado em .env ou em process.env');
    process.exit(2);
  }
  const uri = match.replace(/^\s+|\s+$/g, '').replace(/^"|"$/g,'');
  const dbName = process.env.DATABASE_NAME || (envRaw.match(/DATABASE_NAME="?(.*)"?/) || [])[1] || 'TriallsDB';
  const dbNameClean = String(dbName).replace(/^"|"$/g,'').trim();
  try {
    const client = new MongoClient(uri);
    await client.connect();
    const db = client.db(dbNameClean);
    const docs = await db.collection('kv').find({ key: /counters/i }).toArray();
    console.log(JSON.stringify(docs, null, 2));
    await client.close();
  } catch (e) {
    console.error('Erro ao conectar/consultar MongoDB:', e && e.message ? e.message : e);
    process.exit(3);
  }
}

main();
