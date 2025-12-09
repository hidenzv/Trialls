import { createEvent } from '#base';
import { logger } from '../../../shared/logger.js';
import { getOrCreateGuild } from '#database';
import { AuditLogEvent, PermissionsBitField, EmbedBuilder } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeSend } from '../../utils/discordSafe.js';
const db = getQuickDB();
export default createEvent({
    name: 'defense-antadm',
    event: 'guildMemberUpdate',
    async run(oldMember, newMember) {
        try {
            if (!oldMember || !newMember || !oldMember.roles || !newMember.roles)
                return;
            const guild = newMember.guild;
            const addedRoles = newMember.roles.cache.filter(r => !oldMember.roles.cache.has(r.id));
            if (!addedRoles.size)
                return;
            const adminRole = addedRoles.find((r) => r.permissions.has(PermissionsBitField.Flags.Administrator));
            if (!adminRole)
                return;
            const status = (await db.get(`antadm_${guild.id}`)) || 'off';
            if (status !== 'on')
                return;
            const me = guild.members.me;
            if (!me || adminRole.position >= me.roles.highest.position) {
                logger.warn(`[ANTADM] Hierarquia insuficiente para remover '${adminRole.name}'`, { guild: guild.id });
                return;
            }
            let allowedUsers = [];
            try {
                const doc = await getOrCreateGuild(guild.id);
                allowedUsers = (doc?.defense?.allowedUsers ?? []);
            }
            catch { }
            if (!Array.isArray(allowedUsers))
                allowedUsers = [];
            // aguarda e tenta identificar executor da alteração via auditoria
            const sleep = (ms) => new Promise(res => setTimeout(res, ms));
            let entry;
            for (const delay of [1000, 2000, 3000]) {
                await sleep(delay);
                const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberRoleUpdate, limit: 6 }).catch(() => null);
                const found = audits ? Array.from(audits.entries.values()).find(e => e.target?.id === newMember.id) : undefined;
                if (found) {
                    entry = found;
                    break;
                }
            }
            const executorId = entry?.executor?.id;
            const recentEnough = entry ? (Date.now() - (entry.createdTimestamp ?? Date.now())) <= 30000 : false;
            // Se não conseguimos identificar executor recente, não atuar para evitar retirar de admins permitidos
            if (!recentEnough || !executorId) {
                logger.debug(`[ANTADM] Audit não recente/sem executor`, { member: newMember.id, roles: addedRoles.map(r => r.name) });
                return;
            }
            // Se executor está permitido, não remover
            if (allowedUsers.includes(executorId)) {
                logger.info(`[ANTADM] Executor whitelisted; ignorando`, { executor: executorId });
                return;
            }
            // Executor não permitido: remover e registrar log no canal de defesa
            if (!allowedUsers.includes(executorId)) {
                await newMember.roles.remove(adminRole.id, 'ANT-ADM: executor não permitido');
                logger.info(`[ANTADM] Cargo admin removido`, { member: newMember.id, role: adminRole.id, executor: entry?.executor?.id });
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
            logger.error('[ANTADM] erro', err);
        }
    }
});
