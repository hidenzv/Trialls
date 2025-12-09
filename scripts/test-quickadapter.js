#!/usr/bin/env node
import dotenv from 'dotenv';
dotenv.config();
import { getQuickDB } from '../build/database/quickAdapter.js';

const db = getQuickDB();

async function main() {
  try {
    console.log('Testing QuickAdapter -> MongoDB');
    const all = await db.all();
    console.log('Total keyvals + guilds entries:', all.length);

    // example keys - replace with a known key if you have one
    const sampleKeys = [
      'ant_delete_channel_1109235533005209651',
      'ant_manual_ban_1109235533005209651',
      'antfake_1109235533005209651'
    ];

    for (const k of sampleKeys) {
      const v = await db.get(k);
      console.log(k, '=>', v);
    }

    // list first 20 key entries from all()
    console.log('\nFirst 20 entries (id => value):');
    for (const e of all.slice(0, 20)) {
      console.log(e.id, '=>', typeof e.value === 'object' ? JSON.stringify(e.value).slice(0, 200) : e.value);
    }
  }
  catch (err) {
    console.error('Test failed:', err);
    process.exitCode = 2;
  }
}

main();
