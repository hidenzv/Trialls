import { bootstrap } from "#base";
import { logger } from './shared/logger.js';
import { flushOnce } from './database/aggregator.js';
// Global process handlers to improve resilience and avoid crashing the process
process.on('unhandledRejection', (reason, promise) => {
    try {
        logger.error('Unhandled Rejection at:', promise, 'reason:', reason);
    }
    catch (e) {
        console.error(reason);
    }
});
process.on('uncaughtException', (err) => {
    try {
        logger.error('Uncaught Exception:', err);
    }
    catch (e) {
        console.error(err);
    }
    // give a chance to flush logs and aggregated counters, then exit with failure
    (async () => {
        try {
            await Promise.race([flushOnce(), new Promise(res => setTimeout(res, 1500))]);
        }
        catch (e) { }
        setTimeout(() => process.exit(1), 2000);
    })();
});
process.on('SIGINT', async () => {
    try {
        logger.info('SIGINT received, shutting down gracefully...');
    }
    catch (e) { }
    try {
        await Promise.race([flushOnce(), new Promise(res => setTimeout(res, 1000))]);
    }
    catch (e) { }
    setTimeout(() => process.exit(0), 500);
});
process.on('SIGTERM', async () => {
    try {
        logger.info('SIGTERM received, shutting down gracefully...');
    }
    catch (e) { }
    try {
        await Promise.race([flushOnce(), new Promise(res => setTimeout(res, 1000))]);
    }
    catch (e) { }
    setTimeout(() => process.exit(0), 500);
});
(async () => {
    try {
        await bootstrap({ meta: import.meta });
    }
    catch (err) {
        try {
            logger.error('Bootstrap failed:', err);
        }
        catch (e) {
            console.error(err);
        }
        setTimeout(() => process.exit(1), 500);
    }
})();
