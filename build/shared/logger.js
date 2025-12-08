import { env } from '#env';
const order = { error: 1, warn: 2, info: 3, debug: 4, silent: 5 };
const level = process.env.LOG_LEVEL || env.LOG_LEVEL || 'warn';
function shouldLog(target) {
    return order[target] <= order[level];
}
export const logger = {
    error: (...args) => { if (shouldLog('error'))
        console.error('[GLOBAL]', ...args); },
    warn: (...args) => { if (shouldLog('warn'))
        console.warn('[GLOBAL]', ...args); },
    info: (...args) => { if (shouldLog('info'))
        console.info('[GLOBAL]', ...args); },
    debug: (...args) => { if (shouldLog('debug'))
        console.debug('[GLOBAL]', ...args); },
};
