import { createEvent } from '#base';
import { logger } from '../../../shared/logger.js';
import { getOrCreateGuild } from '#database';
import { AuditLogEvent, PermissionsBitField, EmbedBuilder } from 'discord.js';
import { qdb } from '#database';
import { safeSend } from '../../utils/discordSafe.js';
const db = qdb;
// recent action guard to avoid reacting to our own role add/remove (prevents loops)
const RECENT_ACTIONS = new Map();
function markRecent(memberId, roleId, ttl = 15000) {
    const k = `${memberId}:${roleId}`;
    RECENT_ACTIONS.set(k, Date.now());
    try { setTimeout(() => RECENT_ACTIONS.delete(k), ttl); } catch (e) { }
}
function isRecent(memberId, roleId) {
    const k = `${memberId}:${roleId}`;
    const ts = RECENT_ACTIONS.get(k);
    return !!ts && (Date.now() - ts) < 15000;
}
export default createEvent({
    name: 'defense-antadm',
    event: 'guildMemberUpdate',
    async run(oldMember, newMember) {
        try {
            if (!oldMember || !newMember || !oldMember.roles || !newMember.roles)
                return;
            const guild = newMember.guild;
            // detect role additions and removals
            const addedRoles = newMember.roles.cache.filter(r => !oldMember.roles.cache.has(r.id));
            const removedRoles = oldMember.roles.cache.filter(r => !newMember.roles.cache.has(r.id));
            // ignore events caused by our recent actions
            for (const r of addedRoles.values()) {
                if (isRecent(newMember.id, r.id)) return;
            }
            for (const r of removedRoles.values()) {
                if (isRecent(newMember.id, r.id)) return;
            }
            // prefer additions, but handle removals as well
            let adminRole = addedRoles.find((r) => r.permissions.has(PermissionsBitField.Flags.Administrator));
            let action = 'added';
            if (!adminRole) {
                adminRole = removedRoles.find((r) => r.permissions.has(PermissionsBitField.Flags.Administrator));
                action = adminRole ? 'removed' : null;
            }
            if (!adminRole)
                return;
            const status = (await db.get(`antadm_${guild.id}`)) || 'off';
            if (status !== 'on')
                return;
            const me = guild.members.me;
            if (!me || adminRole.position >= me.roles.highest.position) {
                //logger.warn(`[ANTADM] Hierarquia insuficiente para remover '${adminRole.name}'`, { guild: guild.id });
                return;
            }
            let allowedUsers = [];
            try {
                const doc = await getOrCreateGuild(guild.id);
                allowedUsers = (doc?.defense?.allowedUsers ?? []);
            }
            catch (e) {
                try { console.warn('[ANTADM] getOrCreateGuild failed', e); } catch (e2) { }
            }
            if (!Array.isArray(allowedUsers)) allowedUsers = [];
            // normalize to strings to avoid mismatches
            allowedUsers = allowedUsers.map(x => String(x));
            // aguarda e tenta identificar executor da alteração via auditoria
            const sleep = (ms) => new Promise(res => setTimeout(res, ms));
            let entry;
            // try several delays to allow audit log propagation; search for entry that mentions the specific role id
            for (const delay of [1000, 2000, 3000, 5000, 8000]) {
                await sleep(delay);
                const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 50 }).catch(() => null);
                if (!audits) continue;
                const entries = Array.from(audits.entries.values());
                // prefer an entry that targets this member and whose changes mention the adminRole id
                const found = entries.find(e => e.target?.id === newMember.id && Array.isArray(e.changes) && e.changes.some(ch => JSON.stringify(ch).includes(adminRole.id)));
                // fallback: any entry targeting member
                entry = found || entries.find(e => e.target?.id === newMember.id);
                if (entry) break;
            }
            const executorId = entry?.executor?.id;
            const recentEnough = entry ? (Date.now() - (entry.createdTimestamp ?? Date.now())) <= 60000 : false;
            // Se não conseguimos identificar executor recente, log e não atuar (evita falsos positivos)
            if (!recentEnough || !executorId) {
                try { console.warn('[ANTADM] audit not found or not recent', { member: newMember.id, roles: addedRoles.map(r => r.name), found: !!entry, entryTs: entry?.createdTimestamp, executor: entry?.executor?.id, entryChanges: entry?.changes }); } catch (e) { }
                return;
            }
            // ignore actions executed by the bot itself
            const botId = guild.members?.me?.id;
            if (executorId && botId && String(executorId) === String(botId)) {
                try { console.info('[ANTADM] executor is bot, ignoring'); } catch (e) { }
                return;
            }
            // Se executor está permitido, não remover
            if (allowedUsers.includes(String(executorId))) {
                try { console.info(`[ANTADM] Executor whitelisted; ignorando`, { executor: executorId }); } catch (e) { }
                return;
            }
            // Executor não permitido: atuar conforme ação (se adicionou, remover; se removeu, readicionar)
            if (!allowedUsers.includes(executorId)) {
                try {
                    if (action === 'added') {
                        markRecent(newMember.id, adminRole.id);
                        await newMember.roles.remove(adminRole.id, 'ANT-ADM: executor não permitido');
                        try { console.info(`[ANTADM] Cargo admin removido`, { member: newMember.id, role: adminRole.id, executor: entry?.executor?.id }); } catch (e) { }
                    }
                    else if (action === 'removed') {
                        // attempt to re-add the role to the member
                        try {
                            markRecent(newMember.id, adminRole.id);
                            await newMember.roles.add(adminRole.id, 'ANT-ADM: executor não permitido (revertendo remoção)');
                            try { console.info(`[ANTADM] Cargo admin readicionado`, { member: newMember.id, role: adminRole.id, executor: entry?.executor?.id }); } catch (e) { }
                        }
                        catch (errAdd) {
                            try { console.error('[ANTADM] failed to re-add role', errAdd); } catch (e) { }
                        }
                    }
                }
                catch (e) {
                    try { console.error('[ANTADM] action error', e); } catch (e2) { }
                }
                // Log em canal de defesa configurado via /defesa setlog (mesmo estilo dos outros módulos)
                try {
                    const logId = (await db.get(`defense_${guild.id}.log`)) || (await db.get(`log_ant_adm_${guild.id}`));
                    const ch = logId ? guild.channels.cache.get(String(logId)) : undefined;
                    if (ch && ch.isTextBased()) {
                        const embed = new EmbedBuilder()
                            .setAuthor({
                            name: 'Sistema de Ant-ADM',
                            iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp'
                        })
                            .setColor(0xff0000)
                            .setFooter({ text: `• ${guild.name}` })
                            .setTimestamp()
                            .addFields({ name: '👤 Membro', value: `> <@${newMember.id}> (\`${newMember.id}\`)`, inline: true }, { name: '🏷️ Cargo Removido', value: `> ${adminRole.name} (\`${adminRole.id}\`)`, inline: true }, { name: '👮 Executor', value: entry?.executor ? `> <@${entry.executor.id}> (\`${entry.executor.id}\`)` : '> Desconhecido', inline: false }, { name: '📃 Motivo', value: '> Executor não permitido (Ant-ADM)', inline: false });
                        await safeSend(ch, { embeds: [embed] });
                    }
                }
                catch { }
            }
        }
        catch (err) {
            //logger.error('[ANTADM] erro', err);
        }
    }
});
