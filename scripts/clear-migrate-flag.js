#!/usr/bin/env node
import { qdb } from '../build/database/index.js';

async function main(){
  try {
    const had = await qdb.get('migrated_quickdb_v1');
    if(!had) {
      console.log('Flag not present, nothing to clear.');
      process.exit(0);
    }
    await qdb.delete('migrated_quickdb_v1');
    console.log('Cleared migrated_quickdb_v1 flag. You can re-run the migrator now.');
  }
  catch(e){
    console.error('Error clearing flag:', e);
    process.exit(1);
  }
}

main();
