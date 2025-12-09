import { createEvent } from '#base';
import { getOrCreateGuild } from '#database';
import { EmbedBuilder, AuditLogEvent } from 'discord.js';
import { QuickDB } from 'quick.db';
import { safeSend } from '../../utils/discordSafe.js';
const db = new QuickDB();
export default createEvent({
    name: 'defense-antbot',
    event: 'guildMemberAdd',
    async run(member) {
        try {
            if (!member.guild)
                return;
            if (!member.user.bot)
                return; // só agir quando a conta adicionada for um bot
            const guildId = member.guild.id;
            // verifica se módulo está ativo
            const enabled = (await db.get(`ant_bot_${guildId}`)) || 'off';
            if (enabled !== 'on')
                return;
            // pequena espera para garantir que o audit log seja preenchido
            await new Promise((res) => setTimeout(res, 1000));
            // identifica quem adicionou o bot via audit logs (procura pela entry cujo target seja o bot)
            let executor = undefined;
            try {
                const auditLogs = await member.guild.fetchAuditLogs({ type: AuditLogEvent.BotAdd, limit: 5 });
                const entry = Array.from(auditLogs.entries.values()).find(e => e.target?.id === member.id);
                executor = entry?.executor;
            }
            catch {
                // falha ao buscar audit logs - continuar sem executor
                executor = undefined;
            }
            // Se quem adicionou for o dono do servidor, ou estiver na whitelist, não punir
            try {
                const doc = await getOrCreateGuild(guildId);
                const allowed = (doc?.defense?.allowedUsers ?? []);
                if (executor && (executor.id === member.guild.ownerId || allowed.includes(executor.id))) {
                    ;
                    return;
                }
            }
            catch { }
            // tenta banir (preferível) ou expulsar o bot recém-adicionado, com logs de erro
            const reason = 'Sistema Anti-Bot ativado';
            let removed = false;
            let removalError = null;
            try {
                await member.guild.members.ban(member.id, { reason });
                removed = true;
            }
            catch (err) {
                removalError = err;
                try {
                    await member.kick(reason);
                    removed = true;
                    removalError = null;
                }
                catch (err2) {
                    removalError = err2;
                }
            }
            const logsChannelId = (await db.get(`defense_${guildId}.log`)) || (await db.get(`log_ant_bot_${guildId}`));
            let logs;
            if (logsChannelId) {
                try {
                    const fetched = await member.guild.channels.fetch(logsChannelId).catch(() => null);
                    if (fetched && fetched.isTextBased())
                        logs = fetched;
                }
                catch { }
            }
            const embed = new EmbedBuilder()
                .setAuthor({ name: 'Sistema Anti-Bot' })
                .setColor(0xff0000)
                .setFooter({ text: `• ${member.guild.name}` })
                .setTimestamp()
                .addFields({ name: '👤 Executor', value: `> ${executor?.tag ?? 'Desconhecido'} (\`${executor?.id ?? 'N/A'}\`)`, inline: true }, { name: '🤖 Bot Detectado', value: `> ${member.user.tag} (\`${member.id}\`)`, inline: true }, { name: '📃 Ação', value: `> ${removed ? 'Removido automaticamente' : 'Falha ao remover'}`, inline: true }, { name: '⌚ Horário', value: `> <t:${Math.floor(Date.now() / 1000)}:F>`, inline: true });
            if (removalError) {
                try {
                    embed.addFields({ name: '⚠️ Erro', value: `\`${String(removalError).slice(0, 1000)}\`` });
                }
                catch { }
            }
            if (logs && logs.isTextBased()) {
                await safeSend(logs, { embeds: [embed] }).catch((e) => console.error('Erro ao enviar log Anti-Bot:', e));
            }
            else {
                // fallback: log no console se não houver canal de logs configurado
                return;
            }
        }
        catch (err) {
            console.error('Erro no evento Anti-Bot:', err);
        }
    }
});
