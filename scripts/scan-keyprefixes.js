#!/usr/bin/env node
import dotenv from 'dotenv';
dotenv.config();
import { getQuickDB } from '../build/database/quickAdapter.js';

const db = getQuickDB();

function sanitizePrefix(key) {
  // remove trailing :userId or :something
  if (key.includes(':'))
    key = key.split(':')[0];
  // remove trailing guild-like numeric id (15-20 digits)
  key = key.replace(/_(\d{15,20})$/, '');
  // remove trailing short numeric tokens
  key = key.replace(/_(\d+)$/, '');
  return key;
}

async function main() {
  try {
    console.log('Scanning keys (this may take a while)...');
    const all = await db.all();
    console.log('Total entries scanned:', all.length);
    const counts = new Map();
    for (const e of all) {
      const key = String(e.id);
      const p = sanitizePrefix(key);
      counts.set(p, (counts.get(p) || 0) + 1);
    }
    const arr = Array.from(counts.entries()).sort((a,b) => b[1] - a[1]);
    console.log('\nTop 50 prefixes:');
    for (const [k,v] of arr.slice(0,50)) {
      console.log(`${v.toString().padStart(5)}  ${k}`);
    }
  }
  catch (err) {
    console.error('Error scanning keys:', err);
    process.exitCode = 2;
  }
}

main();
