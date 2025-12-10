#!/usr/bin/env node
import path from 'path';
import fs from 'fs';
import mongoose from 'mongoose';
import adapter from '../build/database/adapter.js';

// load simple .env (if present)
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
    console.error('MONGO_URI not set');
    process.exit(2);
  }
  await mongoose.connect(uri, { dbName: process.env.DATABASE_NAME || 'database' });
  console.log('Mongoose connected for adapter test');

  const testGuild = '1304192254646288405';
  const logsKey = `logs_${testGuild}`;
  const defenseKey = `defense_${testGuild}`;

  console.log('\n=== Read existing logs_... via adapter.get ===');
  const logs = await adapter.get(logsKey);
  console.log('adapter.get(logsKey) =>', logs);

  console.log('\n=== Read existing defense_... via adapter.get ===');
  const defense = await adapter.get(defenseKey);
  console.log('adapter.get(defenseKey) =>', defense);

  console.log('\n=== Test KV write/read/delete via adapter ===');
  const testKey = 'adapter_test_kv_key';
  await adapter.set(testKey, { ts: Date.now(), ok: true });
  const tv = await adapter.get(testKey);
  console.log('after set, adapter.get(testKey) =>', tv);
  await adapter.delete(testKey);
  const tv2 = await adapter.get(testKey);
  console.log('after delete, adapter.get(testKey) =>', tv2);

  await mongoose.disconnect();
  console.log('\nDone.');
}

main().catch(e => { console.error(e); process.exit(1); });
