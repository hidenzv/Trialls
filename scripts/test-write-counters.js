import { qdb, mongoEnabled } from '../build/database/index.js';

const GUILD = process.argv[2] || '1304192254646288405';

async function run() {
  console.log('mongoEnabled:', mongoEnabled);
  try {
    await qdb.set(`counters_${GUILD}.member_raw`, '1366915143732301935');
    await qdb.set(`counters_${GUILD}.voice_raw`, '1366915160715034704');
    await qdb.set(`counters_${GUILD}.member_emoji_raw`, '🖤');
    await qdb.set(`counters_${GUILD}.voice_emoji_raw`, '🖤');
    await qdb.set(`counters_${GUILD}.member`, '1366915143732301935');
    await qdb.set(`counters_${GUILD}.voice`, '1366915160715034704');

    const full = await qdb.get(`counters_${GUILD}`);
    console.log('counters_<guild> (full):', full);
    console.log('member field:', await qdb.get(`counters_${GUILD}.member`));
    console.log('voice field:', await qdb.get(`counters_${GUILD}.voice`));
  }
  catch (e) {
    console.error('erro:', e && e.message ? e.message : e);
  }
}

run().then(() => process.exit(0)).catch(() => process.exit(1));
