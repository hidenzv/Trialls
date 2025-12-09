import { createEvent } from "#base";
import { AuditLogEvent, Colors, EmbedBuilder, AttachmentBuilder, PermissionFlagsBits, } from "discord.js";
import path from 'path';
import fs from 'fs';
import { QuickDB } from 'quick.db';
import { safeSend } from '../../utils/discordSafe.js';
const db = new QuickDB();
export default createEvent({
    name: "log-voice-state",
    event: "voiceStateUpdate",
    async run(oldState, newState) {
        try {
            const guild = newState.guild ?? oldState.guild;
            if (!guild)
                return;
            // pega configuração de logs no QuickDB
            const logs = (await db.get(`logs_${guild.id}`)) || {};
            const channelId = logs['tempocall']; // usa a chave tempocall
            if (!channelId) {
                //console.warn(`[logs] Guild ${guild.id}: slot 'tempocall' não configurado (voice)`);
                return;
            }
            const target = guild.channels.cache.get(channelId);
            if (!target || !target.isTextBased()) {
                //console.warn(`[logs] Guild ${guild.id}: canal 'tempocall' ${channelId} inválido ou não-texto (voice)`);
                return;
            }
            if (newState.member?.user?.bot)
                return;
            const user = newState.member?.user;
            const tag = user?.tag ?? newState.id;
            // Função para resolver cor
            const resolveColor = (color) => {
                const map = {
                    Green: Colors.Green,
                    Red: Colors.Red,
                    Yellow: Colors.Yellow,
                };
                if (color.startsWith("#"))
                    return color;
                return map[color] ?? Colors.Blurple;
            };
            // helper para resolver caminho de imagens locais (procura em build/ e src/)
            const resolveImagePath = (fileName) => {
                try {
                    const candidates = [
                        path.join(process.cwd(), 'build', 'discord', 'images', fileName),
                        path.join(process.cwd(), 'build', 'images', fileName),
                        path.join(process.cwd(), 'src', 'discord', 'images', fileName),
                        path.join(process.cwd(), 'src', 'images', fileName),
                        path.join(process.cwd(), 'discord', 'images', fileName),
                        path.join(process.cwd(), 'images', fileName),
                    ];
                    for (const p of candidates) {
                        try {
                            if (fs.existsSync(p))
                                return p;
                        }
                        catch { }
                    }
                }
                catch (err) {
                    // proteção contra ambientes onde alguma API não existe
                    return null;
                }
                return null;
            };
            const sendLog = async (title, desc, color, imageFile, fields, userId) => {
                const embed = new EmbedBuilder()
                    .setDescription(desc)
                    .setColor(resolveColor(color))
                    .setTimestamp();
                const files = [];
                let imgPath = null;
                if (imageFile) {
                    try {
                        imgPath = resolveImagePath(imageFile);
                    }
                    catch {
                        imgPath = null;
                    }
                    if (imgPath) {
                        try {
                            const attach = new AttachmentBuilder(imgPath);
                            files.push(attach);
                            embed.setAuthor({ name: title, iconURL: `attachment://${path.basename(imgPath)}` });
                        }
                        catch {
                            imgPath = null;
                        }
                    }
                }
                // se não houver imagem, ainda definimos o author com o título (sem ícone)
                if (!imgPath)
                    embed.setAuthor({ name: title });
                // adicionar campos se houver
                if (fields && fields.length)
                    embed.addFields(...fields);
                // footer: ID do usuário (seguido do timestamp mostrado pelo embed)
                try {
                    if (userId)
                        embed.setFooter({ text: `• ID: ${userId}` });
                }
                catch { }
                await safeSend(target, { embeds: [embed], files: files });
            };
            // Tenta resolver quem executou a ação (server mute/deaf) via audit log
            const resolveExecutor = async (action, newValue) => {
                try {
                    // precisa da permissão de ver registro de auditoria
                    if (!guild.members.me?.permissions.has(PermissionFlagsBits.ViewAuditLog))
                        return null;
                    // pequeno atraso para o audit log ser gerado
                    await new Promise(r => setTimeout(r, 2000));
                    // aumentar limite e janela para melhorar chances de encontrar a entrada correta
                    const audits = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberUpdate, limit: 12 });
                    const entries = audits.entries;
                    const recent = Array.from(entries.values())
                        .filter(e => e.target?.id === newState.id)
                        .sort((a, b) => (b.createdTimestamp ?? 0) - (a.createdTimestamp ?? 0));
                    // encontrar a entrada que alterou especificamente mute/deaf para o valor atual
                    let entry = recent.find(e => {
                        const changes = e.changes ?? [];
                        return changes.some(c => {
                            const key = (c.key ?? c['key']);
                            const newVal = (c.new ?? c['new']);
                            if (action === 'mute' && key === 'mute')
                                return Boolean(newVal) === newValue;
                            if (action === 'deaf' && key === 'deaf')
                                return Boolean(newVal) === newValue;
                            return false;
                        });
                    });
                    // fallback: take the most recent entry for the target
                    if (!entry)
                        entry = recent[0];
                    const executor = entry?.executor;
                    if (!executor)
                        return null;
                    // Garantir que é muito recente (evita pegar alterações antigas)
                    const now = Date.now();
                    if ((entry.createdTimestamp ?? now) < now - 30_000)
                        return null; // 30s janela
                    return `<@${executor.id}> \`${executor.tag}\``;
                }
                catch (err) {
                    // se der erro, não quer quebrar o fluxo
                    return null;
                }
            };
            // ====== 1 - Entrou no canal ======
            if (!oldState.channel && newState.channel) {
                await sendLog("Entrou", `O usuário <@${newState.id}> ${newState.member?.user?.username ?? tag} entrou no canal de voz`, "Green", undefined, [
                    { name: 'Canal de voz', value: `<#${newState.channel.id}>`, inline: false }
                ], newState.id);
                return;
            }
            // ====== 2 - Saiu do canal ======
            if (oldState.channel && !newState.channel) {
                await sendLog("Saiu", `O usuário <@${newState.id}> ${newState.member?.user?.username ?? tag} saiu do canal de voz`, "Red", 'leave.png', [
                    { name: 'Canal de voz', value: `<#${oldState.channel.id}>`, inline: false }
                ], newState.id);
                return;
            }
            // ====== 3 - Moveu de canal ======
            if (oldState.channel &&
                newState.channel &&
                oldState.channel.id !== newState.channel.id) {
                await sendLog("Trocou", `O usuário <@${newState.id}> ${newState.member?.user?.username ?? tag} trocou de canal de voz`, "Yellow", 'trade.png', [
                    { name: 'Saiu de', value: `<#${oldState.channel.id}>`, inline: true },
                    { name: 'Entrou em', value: `<#${newState.channel.id}>`, inline: true }
                ], newState.id);
                return;
            }
            // ====== 4 - Self Mute ======
            if (oldState.selfMute !== newState.selfMute) {
                await sendLog(newState.selfMute ? "Mutar" : "Desmutar", `O usuário <@${newState.id}> ${newState.member?.user?.username ?? tag} ${newState.selfMute ? 'se mutou' : 'se desmutou'}.`, newState.selfMute ? "Red" : "Green", newState.selfMute ? 'mute.png' : 'unmute.png', newState.channel ? [{ name: 'Canal de voz', value: `<#${newState.channel.id}>`, inline: false }] : undefined, newState.id);
                return;
            }
            // ====== 5 - Self Deaf ======
            if (oldState.selfDeaf !== newState.selfDeaf) {
                await sendLog(newState.selfDeaf ? "Ensurdecer" : "Desensurdecido", `O usuário <@${newState.id}> ${newState.member?.user?.username ?? tag} ${newState.selfDeaf ? 'se ensurdeceu' : 'se desensurdecou'}.`, newState.selfDeaf ? "Red" : "Green", newState.selfDeaf ? 'silenced.png' : 'on.png', newState.channel ? [{ name: 'Canal de voz', value: `<#${newState.channel.id}>`, inline: false }] : undefined, newState.id);
                return;
            }
            // ====== 6 - Server Mute/Deaf ======
            if (oldState.serverMute !== newState.serverMute) {
                const by = await resolveExecutor('mute', Boolean(newState.serverMute));
                await sendLog(newState.serverMute ? "Mutar" : "Desmutar", `O usuário <@${newState.id}> ${newState.member?.user?.username ?? tag} foi ${newState.serverMute ? 'mutado' : 'desmutado'}${by ? ` por ${by}` : ' pelo servidor'}.`, newState.serverMute ? "Red" : "Green", newState.serverMute ? 'mute.png' : 'unmute.png', newState.channel ? [{ name: 'Canal de voz', value: `<#${newState.channel.id}>`, inline: false }] : undefined, newState.id);
                return;
            }
            if (oldState.serverDeaf !== newState.serverDeaf) {
                const by = await resolveExecutor('deaf', Boolean(newState.serverDeaf));
                await sendLog(newState.serverDeaf ? "Ensurdecer" : "Desensurdecido", `O usuário <@${newState.id}> ${newState.member?.user?.username ?? tag} foi ${newState.serverDeaf ? 'ensurdecido' : 'desensurdecido'}${by ? ` por ${by}` : ' pelo servidor'}.`, newState.serverDeaf ? "Red" : "Green", newState.serverDeaf ? 'silenced.png' : 'on.png', newState.channel ? [{ name: 'Canal de voz', value: `<#${newState.channel.id}>`, inline: false }] : undefined, newState.id);
                return;
            }
        }
        catch (err) {
            console.error("[log-voice-state] erro:", err);
        }
    },
});
