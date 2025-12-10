#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import chalk from 'chalk';
import { qdb } from '../build/database/index.js';

// Usage: node .\scripts\remigrate-keys.js [path/to/problems.json]
// problems.json should be the file produced by verify-migration: tmp/migration_problems.json

const arg = process.argv[2] || path.resolve(process.cwd(), 'tmp', 'migration_problems.json');
if (!fs.existsSync(arg)) {
  console.error('Problems file not found:', arg);
  process.exit(2);
}

const raw = JSON.parse(fs.readFileSync(arg, 'utf8'));
// raw is array of { key, reason }
const keys = raw.map(r => r.key);

// load .env minimally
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

async function remigrate() {
  const uri = process.env.MONGO_URI;
  if (!uri) { console.error('MONGO_URI not set'); process.exit(2); }
  await mongoose.connect(uri, { dbName: process.env.DATABASE_NAME || 'database' });
  const kvModel = mongoose.models.kv || mongoose.model('kv', new mongoose.Schema({}, { strict: false }), 'kv');
  const guildModel = mongoose.models.guild || mongoose.model('guild', new mongoose.Schema({}, { strict: false }), 'guilds');
  const ticketModel = mongoose.models.ticket || mongoose.model('ticket', new mongoose.Schema({}, { strict: false }), 'tickets');
  const memberModel = mongoose.models.member || mongoose.model('member', new mongoose.Schema({}, { strict: false }), 'members');

  // use the adapter (mongo-first)
  // the adapter will fallback appropriately if mongo isn't available
  // qdb variable imported above

  for (const key of keys) {
    try {
      const val = await qdb.get(key);
      if (typeof key !== 'string' || !key) continue;

      // reuse same mapping rules as migrator but for single key
      if (key.startsWith('guild_') && val && typeof val === 'object') {
        const gid = key.slice('guild_'.length);
        await guildModel.findOneAndUpdate({ id: gid }, { $set: { id: gid, channels: val.channels || {}, defense: val.defense || {} } }, { upsert: true });
        console.log('[remigrate] guild ->', key);
        continue;
      }

      if (key.startsWith('logs_modal_') && val && typeof val === 'object') {
        const gid = key.slice('logs_modal_'.length);
        await guildModel.findOneAndUpdate({ id: gid }, { $set: { id: gid, logs_modal: val } }, { upsert: true });
        console.log('[remigrate] logs_modal ->', key);
        continue;
      }

      if (key.startsWith('logs_') && val && typeof val === 'object') {
        const gid = key.slice('logs_'.length);
        await guildModel.findOneAndUpdate({ id: gid }, { $set: { id: gid, channels: val } }, { upsert: true });
        console.log('[remigrate] logs ->', key);
        continue;
      }

      if (key.startsWith('defense_')) {
        const gid = key.slice('defense_'.length);
        await guildModel.findOneAndUpdate({ id: gid }, { $set: { id: gid, defense: val } }, { upsert: true });
        console.log('[remigrate] defense ->', key);
        continue;
      }

      if (key.startsWith('autorole_')) {
        const gid = key.slice('autorole_'.length);
        await guildModel.findOneAndUpdate({ id: gid }, { $set: { id: gid, autorole: val } }, { upsert: true });
        console.log('[remigrate] autorole ->', key);
        continue;
      }

      if ((key.startsWith('tickets_functions_') || key.startsWith('tickets_panel_') || key.startsWith('tickets_logs_') || key.startsWith('tickets_counter_'))) {
        const parts = key.split('_');
        const kind = parts[1] === 'functions' ? 'functions' : (parts[1] === 'panel' ? 'panel' : (parts[1] === 'logs' ? 'logs' : 'counter'));
        const gid = parts[2] || parts[1];
        const setPath = `tickets.${kind}`;
        await guildModel.findOneAndUpdate({ id: gid }, { $set: Object.fromEntries([[setPath, val], ['id', gid]]) }, { upsert: true });
        console.log('[remigrate] tickets ->', key);
        continue;
      }

      if (key.startsWith('counters_')) {
        const gid = key.slice('counters_'.length);
        await guildModel.findOneAndUpdate({ id: gid }, { $set: { id: gid, counters: val } }, { upsert: true });
        console.log('[remigrate] counters ->', key);
        continue;
      }

      if (key.startsWith('ticket_') && val && typeof val === 'object') {
        if (val.threadId) {
          await ticketModel.findOneAndUpdate({ threadId: val.threadId }, { $set: val }, { upsert: true });
        } else {
          await ticketModel.create(val).catch(()=>{});
        }
        console.log('[remigrate] ticket ->', key);
        continue;
      }

      if (key.startsWith('member_') && val && typeof val === 'object') {
        if (val.id && val.guildId) {
          await memberModel.findOneAndUpdate({ id: val.id, guildId: val.guildId }, { $set: val }, { upsert: true });
          console.log('[remigrate] member ->', key);
          continue;
        }
      }

      // fallback: save to kv
      await kvModel.findOneAndUpdate({ key }, { value: val }, { upsert: true });
      console.log('[remigrate] kv ->', key);
    }
    catch (e) {
      console.error('[remigrate] failed', key, e);
    }
  }

  await mongoose.disconnect();
  console.log(chalk.green('[remigrate] Done'));
}

remigrate().catch(e=>{ console.error(e); process.exit(1); });
