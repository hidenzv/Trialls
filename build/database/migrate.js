import chalk from 'chalk';

// QuickDB-based migration has been removed. This function is kept as a no-op
// so `build/database/index.js` can still import it without requiring quick.db.
export async function migrateQuickDBOnce() {
    console.log(chalk.yellow('[mongo-migrate] quick.db migration support removed; skipping migration.'));
    return false;
}
