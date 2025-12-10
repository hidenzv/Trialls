import fs from 'fs';
import path from 'path';
import BetterSqlite3 from 'better-sqlite3';

const dbFile = process.argv[2] || path.resolve(process.cwd(), 'json.sqlite');
if (!fs.existsSync(dbFile)) {
    console.error('json.sqlite not found at', dbFile);
    process.exit(2);
}

console.log('Opening', dbFile);
const db = new BetterSqlite3(dbFile, { readonly: true });

function safeName(n) {
    return String(n).replace(/[^a-z0-9_]/gi, '_').toLowerCase();
}

const tables = db.prepare("SELECT name, type, sql FROM sqlite_master WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%';").all();
const out = { file: dbFile, tables: {} };

for (const t of tables) {
    try {
        const rows = db.prepare(`SELECT * FROM "${t.name}"`).all();
        out.tables[t.name] = { sql: t.sql, rows };
        console.log(`Exported table ${t.name} (${rows.length} rows)`);
    }
    catch (e) {
        console.warn('Failed to read table', t.name, e.message);
    }
}

const outDir = path.resolve(process.cwd(), 'tmp');
if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
const outPath = path.join(outDir, 'quickdb_dump.json');
fs.writeFileSync(outPath, JSON.stringify(out, null, 2));
console.log('Dump written to', outPath);

// also print summary for quick inspection
for (const [name, tbl] of Object.entries(out.tables)) {
    const sample = tbl.rows.slice(0, 3).map(r => r);
    console.log(`Table ${name}: ${tbl.rows.length} rows; sample:`, sample);
}

process.exit(0);
