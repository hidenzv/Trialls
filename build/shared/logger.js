import { env } from '#env';
import fs from 'fs';
import path from 'path';
const order = { error: 1, warn: 2, info: 3, debug: 4, silent: 5 };
const level = process.env.LOG_LEVEL || env.LOG_LEVEL || 'warn';
function shouldLog(target) {
    return order[target] <= order[level];
}

function appendDebugLogLine(line) {
    try {
        const dir = path.resolve(process.cwd(), 'tmp');
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        const file = path.join(dir, 'counters-debug.log');
        fs.appendFileSync(file, line + '\n', { encoding: 'utf8' });
    }
    catch (e) {
        // swallow file errors to avoid crashing the bot
    }
}

function formatLog(levelName, args) {
    try {
        const ts = new Date().toISOString();
        const text = args.map(a => {
            try { return typeof a === 'string' ? a : JSON.stringify(a); } catch { return String(a); }
        }).join(' ');
        return `[${ts}] [${levelName}] ${text}`;
    }
    catch (e) {
        return `[${new Date().toISOString()}] [${levelName}] (unserializable log)`;
    }
}

export const logger = {
    error: (...args) => { if (shouldLog('error'))
        console.error('[GLOBAL]', ...args); },
    warn: (...args) => { if (shouldLog('warn'))
        console.warn('[GLOBAL]', ...args); },
    info: (...args) => { if (shouldLog('info'))
        console.info('[GLOBAL]', ...args); },
    debug: (...args) => {
        if (shouldLog('debug')) {
            try { console.debug('[GLOBAL]', ...args); } catch (e) {}
            try {
                const line = formatLog('DEBUG', args);
                appendDebugLogLine(line);
            }
            catch (e) { }
        }
    },
};
