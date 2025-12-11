import { createEvent } from '#base';
import { qdb } from '#database';
import { bump, bumpObj } from '../../../database/aggregator.js';
const db = qdb;
export default createEvent({
    name: 'track-message-count',
    event: 'messageCreate',
    async run(message) {
        try {
            if (!message || !message.guild)
                return;
            if (message.author?.bot)
                return;
            const guildId = message.guild.id;
            const userId = message.author.id;
            // chaves simples para total e por data
            const totalKey = `msgs_total_${guildId}_${userId}`;
            const today = new Date();
            const yyyy = today.getFullYear();
            const mm = String(today.getMonth() + 1).padStart(2, '0');
            const dd = String(today.getDate()).padStart(2, '0');
            const dateKey = `msgs_date_${guildId}_${userId}_${yyyy}-${mm}-${dd}`;
            // month key YYYY-MM
            const monthKey = `msgs_month_${guildId}_${userId}_${yyyy}-${mm}`;
            // week (ISO week number) — simple approximation using Date methods
            const tmp = new Date(today.getTime());
            // set to nearest Thursday for ISO week calc
            tmp.setDate(tmp.getDate() + 4 - (tmp.getDay() || 7));
            const yearStart = new Date(tmp.getFullYear(), 0, 1);
            const weekNo = Math.ceil((((tmp.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
            const weekKey = `msgs_week_${guildId}_${userId}_${tmp.getFullYear()}-W${String(weekNo).padStart(2, '0')}`;
            // leaderboard por guild (map userId -> total)
            const lbKey = `msgs_lb_${guildId}`;
            // Incrementar contadores básicos (usa add quando disponível)
            // Aggregate counters in-memory and flush periodically (reduces DB I/O)
            try {
                bump(totalKey, 1);
                bump(dateKey, 1);
                bump(monthKey, 1);
                bump(weekKey, 1);
                // leaderboard: increment user entry in an aggregated object
                bumpObj(lbKey, userId, 1);
            }
            catch (e) {
                // if aggregator fails, fallback to direct DB ops to avoid losing data
                try {
                    const cur = (await db.get(totalKey)) || 0;
                    await db.set(totalKey, Number(cur) + 1);
                }
                catch { }
                try {
                    const cur = (await db.get(dateKey)) || 0;
                    await db.set(dateKey, Number(cur) + 1);
                }
                catch { }
                try {
                    const cur = (await db.get(monthKey)) || 0;
                    await db.set(monthKey, Number(cur) + 1);
                }
                catch { }
                try {
                    const cur = (await db.get(weekKey)) || 0;
                    await db.set(weekKey, Number(cur) + 1);
                }
                catch { }
                try {
                    const lb = (await db.get(lbKey)) || {};
                    lb[userId] = (lb[userId] || 0) + 1;
                    await db.set(lbKey, lb);
                }
                catch { }
            }
        }
        catch (err) {
            console.error('[track-message-count] error', err);
        }
    }
});
