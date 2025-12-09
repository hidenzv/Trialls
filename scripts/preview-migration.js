import { getQuickDB } from '../build/database/quickAdapter.js';

function short(obj) {
  try {
    return JSON.stringify(obj, null, 2);
  }
  catch { return String(obj); }
}

function gatherRelated(entries, gid) {
  const related = {};
  for (const e of entries) {
    const id = String(e.id || '');
    if (id === `guild_${gid}`) continue;
    if (id.endsWith(`_${gid}`) || id === `logs_${gid}` || id === `logs_modal_${gid}`) {
      related[id] = e.value;
    }
  }
  return related;
}

function buildMigratedGuild(existingGuild, relatedKV, gid) {
  const g = existingGuild ? JSON.parse(JSON.stringify(existingGuild)) : { id: gid };
  // defense
  if (relatedKV[`defense_${gid}`]) {
    g.defense = relatedKV[`defense_${gid}`];
  }
  // logs -> channels
  if (relatedKV[`logs_${gid}`]) {
    const val = relatedKV[`logs_${gid}`];
    if (typeof val === 'object') {
      g.channels = { ...(g.channels || {}), ...val };
    }
  }
  if (relatedKV[`logs_modal_${gid}`]) {
    g.logs_modal = relatedKV[`logs_modal_${gid}`];
  }
  // autorole
  if (relatedKV[`autorole_${gid}`]) {
    g.autorole = relatedKV[`autorole_${gid}`];
  }
  // tickets
  if (relatedKV[`tickets_panel_${gid}`]) {
    g.ticketsPanel = relatedKV[`tickets_panel_${gid}`];
  }
  if (relatedKV[`tickets_functions_${gid}`]) {
    g.ticketsFunctions = relatedKV[`tickets_functions_${gid}`];
  }
  if (relatedKV[`tickets_logs_${gid}`]) {
    g.ticketsLogs = relatedKV[`tickets_logs_${gid}`];
  }
  return g;
}

async function main() {
  const db = getQuickDB();
  console.log('Collecting DB entries (this may take a moment)...');
  const entries = await db.all();
  // entries: [{id, value}]
  const byId = new Map(entries.map(e => [e.id, e.value]));
  const guildIds = new Set();
  for (const e of entries) {
    const m = String(e.id).match(/^guild_(\d+)$/);
    if (m) guildIds.add(m[1]);
  }
  // also discover ids from keys like defense_<id>, logs_<id>
  const prefixRe = /(defense|logs|tickets_panel|tickets_functions|autorole|logs_modal|tickets_logs)_(\d+)/;
  for (const e of entries) {
    const m = String(e.id || '').match(prefixRe);
    if (m) guildIds.add(m[2]);
  }

  const gidArray = Array.from(guildIds);
  if (gidArray.length === 0) {
    console.log('No guild ids found in DB.');
    return;
  }

  // score guilds by number of related keys
  const scores = gidArray.map(gid => {
    const related = Object.keys(gatherRelated(entries, gid)).length;
    return { gid, related };
  }).sort((a,b)=>b.related-a.related);

  const sample = scores.slice(0,3);
  console.log(`Found ${gidArray.length} guilds. Showing preview for up to ${sample.length} guild(s): ${sample.map(s=>s.gid).join(', ')}`);

  for (const s of sample) {
    const gid = s.gid;
    console.log('\n---\nGuild:', gid, `(related keys: ${s.related})`);
    const existing = byId.get(`guild_${gid}`) || null;
    const related = gatherRelated(entries, gid);
    console.log('\n[BEFORE] existing guild document:');
    console.log(existing ? short(existing) : '(no guild document)');
    console.log('\n[BEFORE] related KV entries:');
    for (const [k,v] of Object.entries(related)) {
      console.log(`- ${k}: ${short(v)}`);
    }
    const migrated = buildMigratedGuild(existing, related, gid);
    console.log('\n[AFTER] migrated guild document (preview):');
    console.log(short(migrated));
  }
}

main().catch(e=>{console.error('Error:', e); process.exit(1);});
