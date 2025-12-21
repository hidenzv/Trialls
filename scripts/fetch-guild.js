#!/usr/bin/env node
const { MongoClient } = require('mongodb');
const fs = require('fs');
(async ()=>{
  try {
    const envRaw = fs.existsSync('.env') ? fs.readFileSync('.env','utf8') : '';
    function getEnv(key){
      const m = envRaw.split(/\r?\n/).find(l=>l.trim().startsWith(key+'='));
      if (m) return m.split(/=/).slice(1).join('=').trim().replace(/^['"]|['"]$/g,'');
      return process.env[key];
    }
    const uri = getEnv('MONGO_URI');
    if (!uri) { console.error('MONGO_URI not found'); process.exit(1); }
    const dbName = getEnv('DATABASE_NAME') || 'TriallsDB';
    const client = new MongoClient(uri);
    await client.connect();
    const db = client.db(dbName);
    const guildId = process.argv[2] || '1448845315036807200';
    const doc = await db.collection('guilds').findOne({ id: guildId });
    console.log(JSON.stringify(doc, null, 2));
    await client.close();
  } catch (e) {
    console.error('ERR', e && e.stack || e);
    process.exit(1);
  }
})();
