#!/usr/bin/env node
const fs = require('fs');
const { MongoClient } = require('mongodb');

async function main() {
  const guildId = process.argv[2];
  if (!guildId) {
    console.error('Uso: node scripts/dumpGuild.js <GUILD_ID>');
    process.exit(2);
  }
  // read .env MONGO_URI (remove optional surrounding quotes)
  let envRaw = '';
  try { envRaw = fs.readFileSync('.env','utf8'); } catch (e) {}
  const match = (process.env.MONGO_URI) ? process.env.MONGO_URI : (envRaw.match(/MONGO_URI="?(.*)"?/) || [])[1];
  if (!match) {
    console.error('MONGO_URI não encontrado em .env ou em process.env');
    process.exit(2);
  }
  const uri = match.replace(/^\s+|\s+$/g, '').replace(/^"|"$/g,'');
  try {
    const client = new MongoClient(uri);
    await client.connect();
    const db = client.db(process.env.DATABASE_NAME || 'TriallsDB');
    const doc = await db.collection('guilds').findOne({ id: guildId });
    console.log(JSON.stringify(doc, null, 2));
    await client.close();
  } catch (e) {
    console.error('Erro ao conectar/consultar MongoDB:', e && e.message ? e.message : e);
    process.exit(3);
  }
}

main();
