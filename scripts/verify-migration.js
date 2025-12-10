#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';

const dumpPath = path.resolve(process.cwd(), 'tmp', 'quickdb_dump.json');
if (!fs.existsSync(dumpPath)) {
  console.error('Dump file not found:', dumpPath);
  process.exit(2);
}

const raw = JSON.parse(fs.readFileSync(dumpPath, 'utf8'));
const rows = raw.tables.json.rows;

const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('MONGO_URI not set. Set it to connect to your MongoDB.');
  process.exit(2);
}

// If .env present, load basic key=value pairs (allow running without exporting env)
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
  await mongoose.connect(uri, { dbName: process.env.DATABASE_NAME || 'database' });
  const Guild = mongoose.model('guild', new mongoose.Schema({}, { strict: false }), 'guilds');
  const KV = mongoose.model('kv', new mongoose.Schema({}, { strict: false }), 'kv');

  let total = 0;
  let ok = 0;
  const problems = [];

  for (const r of rows) {
    total++;
    const key = r.ID;
    let parsed;
    try { parsed = JSON.parse(r.json); } catch { parsed = r.json; }

    // mapping decisions similar to migrator
    const m = String(key).match(/^(.*)_([0-9]{15,20})(?:\.(.+))?$/);
    if (m) {
      const prefix = m[1];
      const gid = m[2];
      const pathPart = m[3];
      try {
        const doc = await Guild.findOne({ id: gid }).lean().exec();
        if (!doc) {
          // if prefix is not guild-mapped, expect kv
          if (['logs','defense','autorole','tickets','tickets_functions','tickets_panel','tickets_logs','tickets_counter','counters','logs_modal','guild'].includes(prefix)) {
            problems.push({ key, reason: 'guild doc missing' });
            continue;
          }
          // else check KV
          const kv = await KV.findOne({ key }).lean().exec();
          if (!kv) problems.push({ key, reason: 'kv missing' }); else ok++;
          continue;
        }
        // doc exists; verify mapped field
        if (prefix === 'logs') {
          if (pathPart) {
            const val = doc.channels && doc.channels[pathPart];
            if (typeof val === 'undefined') problems.push({ key, reason: 'channels.'+pathPart+' missing' }); else ok++;
            continue;
          }
          if (!doc.channels) problems.push({ key, reason: 'channels missing' }); else ok++;
          continue;
        }
        if (prefix === 'logs_modal') {
          if (pathPart) {
            const val = doc.logs_modal && doc.logs_modal[pathPart];
            if (typeof val === 'undefined') problems.push({ key, reason: 'logs_modal.'+pathPart+' missing' }); else ok++;
            continue;
          }
          if (typeof doc.logs_modal === 'undefined') problems.push({ key, reason: 'logs_modal missing' }); else ok++;
          continue;
        }
        if (prefix === 'defense') {
          if (pathPart) {
            const val = doc.defense && doc.defense[pathPart];
            if (typeof val === 'undefined') problems.push({ key, reason: 'defense.'+pathPart+' missing' }); else ok++;
            continue;
          }
          if (typeof doc.defense === 'undefined') problems.push({ key, reason: 'defense missing' }); else ok++;
          continue;
        }
        if (prefix.startsWith('tickets')) {
          // handle tickets_functions, tickets_panel, tickets_logs, tickets_counter
          const sub = prefix.replace(/^tickets_?/, '');
          if (typeof doc.tickets === 'undefined') problems.push({ key, reason: 'tickets missing' }); else {
            if (sub === 'functions' && typeof doc.tickets.functions === 'undefined') problems.push({ key, reason: 'tickets.functions missing' });
            else if (sub === 'panel' && typeof doc.tickets.panel === 'undefined') problems.push({ key, reason: 'tickets.panel missing' });
            else if (sub === 'logs' && typeof doc.tickets.logs === 'undefined') problems.push({ key, reason: 'tickets.logs missing' });
            else if (sub === 'counter' && typeof doc.tickets.counter === 'undefined') problems.push({ key, reason: 'tickets.counter missing' });
            else ok++;
          }
          continue;
        }
        if (prefix === 'autorole') {
          if (typeof doc.autorole === 'undefined') problems.push({ key, reason: 'autorole missing' }); else ok++;
          continue;
        }
        if (prefix === 'counters') {
          if (typeof doc.counters === 'undefined') problems.push({ key, reason: 'counters missing' }); else ok++;
          continue;
        }
        if (prefix === 'guild') {
          ok++; // guild_<id> presence already validated by doc
          continue;
        }
        // fallback: check KV
        const kv = await KV.findOne({ key }).lean().exec();
        if (!kv) problems.push({ key, reason: 'kv missing (fallback)' }); else ok++;
      }
      catch (e) { problems.push({ key, reason: 'error checking', e: String(e) }); }
    }
    else {
      // not guild-suffixed: should live in kv
      const kv = await KV.findOne({ key }).lean().exec();
      if (!kv) problems.push({ key, reason: 'kv missing' }); else ok++;
    }
  }

  console.log('Checked', total, 'keys. OK:', ok, 'Problems:', problems.length);
  if (problems.length > 0) {
    console.log('Sample problems:');
    console.log(problems.slice(0, 50));
    try {
      const outDir = path.resolve(process.cwd(), 'tmp');
      if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
      const outPath = path.join(outDir, 'migration_problems.json');
      fs.writeFileSync(outPath, JSON.stringify(problems, null, 2), 'utf8');
      console.log('Wrote problems file to', outPath);
    }
    catch (e) {
      console.error('Failed to write problems file', e);
    }
  }

  await mongoose.disconnect();
  if (problems.length > 0) process.exitCode = 2;
}

main().catch(e=>{ console.error(e); process.exit(1); });
