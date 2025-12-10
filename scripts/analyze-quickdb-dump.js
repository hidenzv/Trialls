import fs from 'fs';
import path from 'path';

const dumpPath = path.resolve(process.cwd(), 'tmp', 'quickdb_dump.json');
if (!fs.existsSync(dumpPath)) {
  console.error('Dump not found:', dumpPath);
  process.exit(2);
}

const raw = JSON.parse(fs.readFileSync(dumpPath, 'utf8'));
const rows = raw.tables.json.rows;

const prefixCounts = new Map();
const problematic = [];

for (const r of rows) {
  const id = r.ID;
  // check if ends with _<digits> or contains colon patterns
  const m = String(id).match(/^(.*)_([0-9]{15,20})(?:\..*)?$/);
  if (m) {
    const prefix = m[1];
    prefixCounts.set(prefix, (prefixCounts.get(prefix) || 0) + 1);
  } else {
    // keys that don't match guild-suffixed pattern
    problematic.push(id);
  }
}

const sorted = Array.from(prefixCounts.entries()).sort((a,b)=>b[1]-a[1]);
console.log('Top prefixes (prefix -> count):');
for (const [p,c] of sorted.slice(0,50)) console.log(p, '->', c);

console.log('\nTotal keys:', rows.length);
console.log('Prefixes count:', prefixCounts.size);
console.log('Problematic keys (do not end with _<guildId>):', problematic.length);
if (problematic.length > 0) {
  console.log('Sample problematic keys:');
  console.log(problematic.slice(0,50).join('\n'));
}

process.exit(0);
