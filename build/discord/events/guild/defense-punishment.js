import { getOrCreateGuild } from '#database';
import { AuditLogEvent, EmbedBuilder } from 'discord.js';
import { QuickDB } from 'quick.db';
const db = new QuickDB();
function parseDurationStr(str, fallback = '5m') {
    const m = str?.match?.(/^([0-9]+)([smhd])$/);
    const val = m ? Number(m[1]) : Number((fallback || '5m').replace(/[^0-9]/g, '')) || 5;
    const unit = m ? m[2] : (fallback || '5m').replace(/[0-9]/g, '') || 'm';
    const mul = unit === 's' ? 1000 : unit === 'm' ? 60 * 1000 : unit === 'h' ? 60 * 60 * 1000 : 24 * 60 * 60 * 1000;
    return val * mul;
}
export default function setupDefensePunishment(client) {
    const processedLogs = new Set();
    // 🚫 ANTI-BAN MANUAL
    client.on("guildBanAdd", async (ban) => {
        try {
            const guild = ban.guild;
            const user = ban.user;
            const verificando = await db.get("ant_manual_ban_" + guild.id);
            if (!verificando || verificando === "off")
                return;
            // Retry para garantir obtenção do executor
            const sleep = (ms) => new Promise(r => setTimeout(r, ms));
            let entry;
            for (const d of [1000, 2000, 3000]) {
                await sleep(d);
                const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 6 }).catch(() => null);
                entry = audits?.entries.first();
                if (entry)
                    break;
            }
            if (!entry)
                return;
            if (entry.executor?.id === "405083054512668672")
                return;
            if (entry.createdTimestamp && (Date.now() - entry.createdTimestamp > 30000))
                return;
            const logId = `${entry.id}-${entry.executor?.id}-${entry.target?.id}`;
            if (processedLogs.has(logId))
                return;
            processedLogs.add(logId);
            setTimeout(() => processedLogs.delete(logId), 30000);
            const executor = entry.executor?.id ? await guild.members.fetch(entry.executor.id).catch(() => null) : null;
            if (!executor || executor.id === client.user.id)
                return;
            // Garantir que o bot pode punir
            const me = guild.members.me;
            if (!me)
                return;
            const canModerate = me.permissions.has('ModerateMembers');
            const canManageRoles = me.permissions.has('ManageRoles');
            const canBan = me.permissions.has('BanMembers') || me.permissions.has('Administrator');
            if (!canModerate && !canManageRoles && !canBan)
                return;
            const logs_channel_id = (await db.get(`defense_${guild.id}.log`)) || (await db.get("log_ant_puni" + guild.id));
            const logs_channel = logs_channel_id ? guild.channels.cache.get(logs_channel_id) : undefined;
            const durStr = (await db.get(`punishmentDuration_${guild.id}`));
            const embed = new EmbedBuilder()
                .setAuthor({ name: "Sistema Anti-Ban (Usuário)", iconURL: "https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp" })
                .setColor(0xff0000)
                .setTimestamp()
                .addFields({ name: "👮 Executor do Ban", value: entry.executor ? `> ${entry.executor.tag} (\`${entry.executor.id}\`)` : "> (não identificado)" }, { name: "🙍 Usuário Banido", value: `> ${user.tag} (\`${user.id}\`)` }, { name: "📃 Motivo", value: "> Banimento não autorizado pelo bot." }, { name: "⌚ Punição", value: `> Timeout \`${durStr || '5m'}\``, inline: true }, { name: "📆 Data", value: `> <t:${Math.floor(Date.now() / 1000)}:F>` });
            if (logs_channel && logs_channel.isTextBased())
                logs_channel.send({ embeds: [embed] });
            // Whitelist: se o executor estiver permitido, não punir
            try {
                const doc = await getOrCreateGuild(guild.id);
                const allowed = (doc?.defense?.allowedUsers ?? []);
                if (executor && allowed.includes(executor.id)) {
                    console.debug(`[ANT-PUNISH] Executor whitelisted ${executor.id}; ignorando punição (ban).`);
                    return;
                }
            }
            catch { }
            if (executor?.user.bot) {
                await guild.members.ban(executor.id, { reason: "Sistema Anti-Ban: Bot não autorizado" }).catch(() => null);
            }
            else if (executor?.manageable) {
                await executor.roles.set([], "Sistema Anti-Ban Manual");
                const durationMs = parseDurationStr(durStr, '5m');
                await executor.timeout(durationMs, "Sistema Anti-Ban Manual: Banimento não autorizado").catch(() => null);
            }
            else {
                // Se não gerenciável, ao menos registrar
                console.warn(`[ANT-PUNISH] Executor ${executor?.id} não gerenciável para punição (ban).`);
            }
        }
        catch (err) {
            console.error("❌ Erro no evento guildBanAdd:", err);
        }
    });
    // 🚫 ANTI-KICK MANUAL
    client.on("guildMemberRemove", async (member) => {
        try {
            const guild = member.guild;
            const verificando = await db.get("ant_manual_ban_" + guild.id);
            if (!verificando || verificando === "off")
                return;
            // pequena janela de retries para garantir correspondência
            const sleep = (ms) => new Promise(r => setTimeout(r, ms));
            let entry;
            for (const d of [1000, 2000, 3000]) {
                await sleep(d);
                const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 6 }).catch(() => null);
                const found = audits ? audits.entries.find((e) => e.target?.id === member.id) : undefined;
                if (found) {
                    entry = found;
                    break;
                }
            }
            if (!entry || entry.target?.id !== member.id)
                return;
            if (entry.executor?.id === "405083054512668672")
                return;
            const executor = entry.executor?.id ? await guild.members.fetch(entry.executor.id).catch(() => null) : null;
            if (!executor || executor.id === client.user.id)
                return;
            const me = guild.members.me;
            if (!me)
                return;
            const canModerate = me.permissions.has('ModerateMembers');
            const canManageRoles = me.permissions.has('ManageRoles');
            const canBan = me.permissions.has('BanMembers') || me.permissions.has('Administrator');
            if (!canModerate && !canManageRoles && !canBan)
                return;
            const logId = `${entry.id}-${entry.executor?.id}-${entry.target?.id}`;
            if (processedLogs.has(logId))
                return;
            processedLogs.add(logId);
            setTimeout(() => processedLogs.delete(logId), 30000);
            const logs_channel_id = (await db.get(`defense_${guild.id}.log`)) || (await db.get("log_ant_puni" + guild.id));
            const logs_channel = logs_channel_id ? guild.channels.cache.get(logs_channel_id) : undefined;
            const durStr2 = (await db.get(`punishmentDuration_${guild.id}`));
            const embed = new EmbedBuilder()
                .setAuthor({ name: "Sistema Anti-Kick (Usuário)", iconURL: "https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp" })
                .setColor(0xff0000)
                .setTimestamp()
                .addFields({ name: "👮 Executor do Kick", value: entry.executor ? `> ${entry.executor.tag} (\`${entry.executor.id}\`)` : "> (não identificado)" }, { name: "🙍 Usuário Expulso", value: `> ${member.user.tag} (\`${member.id}\`)` }, { name: "📃 Motivo", value: "> Expulsão não autorizada pelo bot." }, { name: "⌚ Punição", value: `> Timeout \`${durStr2 || '5m'}\``, inline: true }, { name: "📆 Data", value: `> <t:${Math.floor(Date.now() / 1000)}:F>` });
            if (logs_channel && logs_channel.isTextBased())
                logs_channel.send({ embeds: [embed] });
            // Whitelist: se o executor estiver permitido, não punir
            try {
                const doc = await getOrCreateGuild(guild.id);
                const allowed = (doc?.defense?.allowedUsers ?? []);
                if (executor && allowed.includes(executor.id)) {
                    console.debug(`[ANT-PUNISH] Executor whitelisted ${executor.id}; ignorando punição (kick).`);
                    return;
                }
            }
            catch { }
            if (executor?.user.bot) {
                await guild.members.ban(executor.id, { reason: "Sistema Anti-Kick: Bot não autorizado" }).catch(() => null);
            }
            else if (executor?.manageable) {
                await executor.roles.set([], "Sistema Anti-Kick Manual");
                const durationMs2 = parseDurationStr(durStr2, '5m');
                await executor.timeout(durationMs2, "Sistema Anti-Kick Manual: Expulsão não autorizada").catch(() => null);
            }
            else {
                console.warn(`[ANT-PUNISH] Executor ${executor?.id} não gerenciável para punição (kick).`);
            }
        }
        catch (err) {
            console.error("❌ Erro no evento guildMemberRemove:", err);
        }
    });
    // 🚫 ANTI-CASTIGO MANUAL (Timeout)
    client.on("guildMemberUpdate", async (oldMember, newMember) => {
        try {
            const guild = newMember.guild;
            if (!guild)
                return;
            const verificando = await db.get("ant_manual_ban_" + guild.id);
            if (!verificando || verificando === "off")
                return;
            const oldTimeout = oldMember.communicationDisabledUntilTimestamp;
            const newTimeout = newMember.communicationDisabledUntilTimestamp;
            if (!oldTimeout && newTimeout) {
                await new Promise(r => setTimeout(r, 1000));
                // Retry leve para update
                const auditLogs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 6 });
                const entry = auditLogs.entries.find((e) => e.target?.id === newMember.id &&
                    e.changes?.some((c) => c.key === "communication_disabled_until"));
                if (!entry)
                    return;
                if (entry.executor?.id === "405083054512668672")
                    return;
                const executor = entry.executor?.id ? await guild.members.fetch(entry.executor.id).catch(() => null) : null;
                if (!executor || executor.id === client.user.id)
                    return;
                const logId = `${entry.id}-${entry.executor?.id}-${entry.target?.id}`;
                if (processedLogs.has(logId))
                    return;
                processedLogs.add(logId);
                setTimeout(() => processedLogs.delete(logId), 30000);
                const logs_channel_id = (await db.get(`defense_${guild.id}.log`)) || (await db.get("log_ant_puni" + guild.id));
                const logs_channel = logs_channel_id ? guild.channels.cache.get(logs_channel_id) : undefined;
                const durStr3 = (await db.get(`punishmentDuration_${guild.id}`));
                const embed = new EmbedBuilder()
                    .setAuthor({ name: "Sistema Anti-Castigo (Usuário)", iconURL: "https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp" })
                    .setColor(0xff0000)
                    .setTimestamp()
                    .addFields({ name: "👮 Executor do Castigo", value: entry.executor ? `> ${entry.executor.tag} (\`${entry.executor.id}\`)` : "> (não identificado)" }, { name: "🙍 Membro Castigado", value: `> ${newMember.user.tag} (\`${newMember.id}\`)` }, { name: "📃 Motivo", value: "> Timeout não autorizado pelo bot." }, { name: "⌚ Punição", value: `> Timeout \`${durStr3 || '5m'}\``, inline: true }, { name: "📆 Data", value: `> <t:${Math.floor(Date.now() / 1000)}:F>` });
                if (logs_channel && logs_channel.isTextBased())
                    logs_channel.send({ embeds: [embed] });
                // Whitelist: se o executor estiver permitido, não punir
                try {
                    const doc = await getOrCreateGuild(guild.id);
                    const allowed = (doc?.defense?.allowedUsers ?? []);
                    if (executor && allowed.includes(executor.id)) {
                        console.debug(`[ANT-PUNISH] Executor whitelisted ${executor.id}; ignorando punição (timeout).`);
                        return;
                    }
                }
                catch { }
                const me = guild.members.me;
                if (!me)
                    return;
                const canModerate = me.permissions.has('ModerateMembers');
                const canManageRoles = me.permissions.has('ManageRoles');
                if (!canModerate && !canManageRoles)
                    return;
                if (executor?.user.bot) {
                    await guild.members.ban(executor.id, { reason: "Sistema Anti-Castigo: Bot não autorizado" }).catch(() => null);
                }
                else if (executor?.manageable) {
                    await executor.roles.set([], "Sistema Anti-Castigo Manual");
                    const durationMs3 = parseDurationStr(durStr3, '5m');
                    await executor.timeout(durationMs3, "Sistema Anti-Castigo Manual: Castigo não autorizado").catch(() => null);
                }
                else {
                    console.warn(`[ANT-PUNISH] Executor ${executor?.id} não gerenciável para punição (timeout).`);
                }
            }
        }
        catch (err) {
            console.error("❌ Erro no evento guildMemberUpdate:", err);
        }
    });
}
