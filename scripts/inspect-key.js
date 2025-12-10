#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
// quick.db support removed; we only inspect Mongo and sqlite file timestamp

// Usage: node .\scripts\inspect-key.js <key>
const key = process.argv[2];
if (!key) {
  console.error('Usage: node .\\scripts\\inspect-key.js <key>');
  process.exit(2);
}

// load .env simple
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

async function main() {
  const uri = process.env.MONGO_URI;
  if (!uri) {
    console.error('MONGO_URI not set in environment or .env');
    process.exit(2);
  }
  await mongoose.connect(uri, { dbName: process.env.DATABASE_NAME || 'database' });
  const Guild = mongoose.model('guild', new mongoose.Schema({}, { strict: false }), 'guilds');
  const KV = mongoose.model('kv', new mongoose.Schema({}, { strict: false }), 'kv');

  console.log('Inspecting key:', key);
  // quick.db support removed; show last modification of json.sqlite (if present)
  const sqlitePath = path.resolve(process.cwd(), 'json.sqlite');
  if (fs.existsSync(sqlitePath)) {
    const st = fs.statSync(sqlitePath);
    console.log('quick.db file lastWrite:', st.mtime.toISOString());
  }
  else {
    console.log('quick.db not installed and json.sqlite not present');
  }

  // check kv collection
  try {
    const kv = await KV.findOne({ key }).lean().exec();
    console.log('kv collection:', kv ? JSON.stringify(kv.value) : '(not present)');
  }
  catch (e) {
    console.error('Error reading kv collection:', e.message);
  }

  // parse guild-scoped keys
  const m = String(key).match(/^(.*)_([0-9]{15,20})(?:\.(.+))?$/);
  if (m) {
    const prefix = m[1];
    const gid = m[2];
    const pathPart = m[3];
    console.log('Detected guild key -> prefix:', prefix, 'guildId:', gid, 'path:', pathPart ?? '(none)');
    const doc = await Guild.findOne({ id: gid }).lean().exec();
    if (!doc) {
      console.log('guilds document: (not found)');
    }
    else {
      console.log('guilds document id found. Showing relevant fields:');
      // show defense
      if (doc.defense) console.log(' guild.defense =', JSON.stringify(doc.defense));
      // show channels/logs
      if (doc.channels) console.log(' guild.channels =', JSON.stringify(doc.channels));
      if (doc.logs_modal) console.log(' guild.logs_modal =', JSON.stringify(doc.logs_modal));
      // check mapped places for the specific key
      if (prefix === 'logs') {
        if (pathPart) console.log(' mapped logs.' + pathPart + ' =', doc.channels ? doc.channels[pathPart] : undefined);
        else console.log(' mapped channels =', doc.channels);
      }
      if (prefix === 'logs_modal') {
        if (pathPart) console.log(' mapped logs_modal.' + pathPart + ' =', doc.logs_modal ? doc.logs_modal[pathPart] : undefined);
        else console.log(' mapped logs_modal =', doc.logs_modal);
      }
      if (prefix === 'defense') {
        if (pathPart) console.log(' mapped defense.' + pathPart + ' =', doc.defense ? doc.defense[pathPart] : undefined);
        else console.log(' mapped defense =', doc.defense);
      }
      // try direct prefix
      const direct = doc ? doc[prefix] : undefined;
      if (typeof direct !== 'undefined') console.log(` direct doc.${prefix} = ${JSON.stringify(direct)}`);
    }
  }

  await mongoose.disconnect();
}

main().catch(e => { console.error(e); process.exit(1); });
