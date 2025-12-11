#!/usr/bin/env node
import { bump, bumpObj, clearByGuildId, flushOnce } from '../build/database/aggregator.js';
import dbAdapter from '../build/database/adapter.js';

(async function(){
    const gid = 'test_guild_12345';
    const numKey = `tickets_${gid}.ticketsCounter`;
    const objKey = `leaderboard_${gid}`;

    // ensure clean
    await dbAdapter.delete(numKey).catch(()=>{});
    await dbAdapter.delete(objKey).catch(()=>{});

    // add pending increments
    bump(numKey, 5);
    bumpObj(objKey, 'u1', 3);

    // clear pending for this guild
    clearByGuildId(gid);

    // flush (should not write cleared entries)
    await flushOnce();

    const num = await dbAdapter.get(numKey);
    const obj = await dbAdapter.get(objKey);

    console.log('after clear & flush, numeric key:', num);
    console.log('after clear & flush, object key:', obj);

    process.exit(0);
})();
