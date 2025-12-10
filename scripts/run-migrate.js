#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import chalk from 'chalk';
import { migrateQuickDBOnce } from '../build/database/migrate.js';
import { guildSchema } from '../build/database/schemas/guild.js';
import { memberSchema } from '../build/database/schemas/member.js';
import { ticketSchema } from '../build/database/schemas/ticket.js';
import { kvSchema } from '../build/database/schemas/kv.js';

// load .env if exists (simple parser) so user can store MONGO_URI there
const envPath = path.resolve(process.cwd(), '.env');
if (!process.env.MONGO_URI && fs.existsSync(envPath)) {
    try {
        const content = fs.readFileSync(envPath, 'utf8');
        for (const line of content.split(/\r?\n/)) {
            const m = line.match(/^\s*([A-Za-z0-9_\.]+)\s*=\s*(.*)\s*$/);
            if (!m) continue;
            let val = m[2];
            // remove a single surrounding pair of quotes if present
            if (val.startsWith('"') && val.endsWith('"')) val = val.slice(1, -1);
            if (val.startsWith("'") && val.endsWith("'")) val = val.slice(1, -1);
            // also strip any extra stray quotes at the start/end (defensive)
            val = val.replace(/^['"]+|['"]+$/g, '');
            val = val.trim();
            if (!process.env[m[1]]) process.env[m[1]] = val;
        }
    }
    catch (e) {
        // ignore parsing errors
    }
}

async function main() {
    const uri = process.env.MONGO_URI;
    if (!uri) {
        console.error(chalk.red('MONGO_URI not set. Aborting migration.'));
        process.exit(1);
    }
    const dbName = process.env.DATABASE_NAME || 'database';
    try {
        console.log(chalk.blue('Connecting to MongoDB...'));
        // diagnostic: show scheme and a masked preview of the URI
        try {
            const schemeMatch = uri.match(/^([a-z0-9+.-]+):/i);
            console.log(chalk.gray('[diagnostic] MONGO_URI scheme:'), schemeMatch ? schemeMatch[1] : '<none>');
            const masked = uri.replace(/(:\/\/)([^@]+)@/, '$1***@');
            console.log(chalk.gray('[diagnostic] MONGO_URI preview:'), masked.slice(0, 80) + (masked.length > 80 ? '...' : ''));
        }
        catch { }
        await mongoose.connect(uri, { dbName });
        console.log(chalk.green('MongoDB connected'));
        // register models required by migrator
        mongoose.model('guild', guildSchema, 'guilds');
        mongoose.model('member', memberSchema, 'members');
        mongoose.model('ticket', ticketSchema, 'tickets');
        mongoose.model('kv', kvSchema, 'kv');

        const migrated = await migrateQuickDBOnce();
        if (migrated) {
            console.log(chalk.green('[migrate-runner] Migration completed successfully'));
        }
        else {
            console.log(chalk.yellow('[migrate-runner] No migration performed (already migrated or error).'));
        }
    }
    catch (e) {
        console.error('[migrate-runner] error', e);
        process.exitCode = 1;
    }
    finally {
        try {
            await mongoose.disconnect();
        }
        catch { }
    }
}

main();
