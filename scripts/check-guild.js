#!/usr/bin/env node
import mongoose from 'mongoose';
import fs from 'fs';
import path from 'path';

const envPath = path.resolve(process.cwd(), '.env');
if (!process.env.MONGO_URI && fs.existsSync(envPath)) {
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z0-9_\.]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    let val = m[2];
    if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
    if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1);
    val = val.replace(/^['"]+|['"]+$/g, '').trim();
    if (!process.env[m[1]]) process.env[m[1]] = val;
  }
}

const gid = process.argv[2];
if (!gid) {
  console.error('Usage: node .\\scripts\\check-guild.js <guildId>');
  process.exit(2);
}

async function main(){
  const uri = process.env.MONGO_URI;
  if (!uri) { console.error('MONGO_URI not set'); process.exit(2); }
  await mongoose.connect(uri, { dbName: process.env.DATABASE_NAME || 'database' });
  const Guild = mongoose.model('guild', new mongoose.Schema({}, { strict: false }), 'guilds');
  const doc = await Guild.findOne({ id: gid }).lean().exec();
  if (!doc) {
    console.log('Guild document not found for', gid);
  } else {
    console.log(JSON.stringify(doc, null, 2));
  }
  await mongoose.disconnect();
}

main().catch(e=>{ console.error(e); process.exit(1); });
