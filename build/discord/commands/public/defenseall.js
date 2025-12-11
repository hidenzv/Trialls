import { createCommand } from '#base';
import { getOrCreateGuild } from '#database';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, PermissionFlagsBits, TextInputBuilder, TextInputStyle } from 'discord.js';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { qdb } from '#database';
import { cachedGet, setAndCache } from '../../../database/guildCache.js';
import { logger } from '../../../shared/logger.js';
const db = qdb;
export default createCommand({
    name: 'defesa',
    description: 'Sistema de defesa: ligar/desligar e configurar parâmetros',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.Administrator],
    options: [
        { name: 'painel', description: 'Abrir painel de controles', type: 1 },
        {
            name: 'setlog',
            description: 'Definir canal de logs da defesa',
            type: 1,
            options: [{ name: 'canal', description: 'Canal de texto', type: 7, required: true }]
        }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const sub = interaction.options.getSubcommand(false) ?? 'status';
        // ACK rápido para evitar "The application did not respond" ao abrir o painel.
        if (sub === 'painel') {
                try {
                    // ACK rápido para evitar "The application did not respond"
                    await interaction.deferReply();
                }
                catch (err) { }
        }
        const key = `defense_${guild.id}`;
        if (sub === 'setlog') {
            const channel = interaction.options.getChannel('canal', true);
            await db.set(`${key}.log`, channel.id);
            await interaction.reply({ content: `🧾 Canal de logs definido para ${channel}.`, ephemeral: true });
            return;
        }
        if (sub === 'painel') {
            const guildId = guild.id;
            const statusIcon = (v) => (v === 'on' || v === 'online') ? '🟢' : (v === 'off' || v === 'offline') ? '🔴' : '⚪';
                const buildState = async () => {
                const guildDoc = await getOrCreateGuild(guildId).catch(() => null);
                const allowedUsers = Array.isArray(guildDoc?.defense?.allowedUsers) ? guildDoc.defense.allowedUsers : [];
                const antRole = (await db.get(`ant_delete_role_${guildId}`)) || 'off';
                const antChannel = (await db.get(`ant_delete_channel_${guildId}`)) || 'off';
                const antPunish = (await db.get(`ant_manual_ban_${guildId}`)) || 'off';
                const antLink = (await db.get(`ant_link_${guildId}`)) || 'off';
                const antBot = (await db.get(`ant_bot_${guildId}`)) || 'off';
                const antFake = (await db.get(`antfake_${guildId}`)) || 'offline';
                const antSpam = (await db.get(`antspam_${guildId}`)) || 'off';
                const antAdm = (await db.get(`antadm_${guildId}`)) || 'off';
                const minAge = (await db.get(`defense_${guildId}.minAge`)) || '152d';
                // Prefer storing limits inside guild.defense for consistency.
                const roleLimit = (await db.get(`defense_${guildId}.roleLimit`)) || (await db.get(`roleLimit_${guildId}`)) || (await db.get(`rclimit_${guildId}`)) || null;
                const channelLimit = (await db.get(`defense_${guildId}.channelLimit`)) || (await db.get(`channelLimit_${guildId}`)) || (await db.get(`rclimit_${guildId}`)) || null;
                const spamLimit = (await db.get(`defense_${guildId}.spamLimit`)) || (await db.get(`spamLimit_${guildId}`)) || null;
                const punishDuration = (await db.get(`defense_${guildId}.punishmentDuration`)) || (await db.get(`punishmentDuration_${guildId}`)) || null;
                const logChannelId = (await db.get(`defense_${guildId}.log`)) || null;
                return { antRole, antChannel, antPunish, antLink, antBot, antFake, antSpam, antAdm, minAge, allowedUsers, roleLimit, channelLimit, spamLimit, punishDuration, logChannelId };
            };
            const buildEmbed = (st) => {
                const roleLimit = (st.roleLimit ?? null);
                const channelLimit = (st.channelLimit ?? null);
                const spamLimit = (st.spamLimit ?? null);
                const punishDuration = (st.punishDuration ?? null);
                return new EmbedBuilder()
                    .setAuthor({ name: 'Sistema de defesa', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                    .setColor(0x2b2d31)
                    .addFields({ name: '1️⃣ 📦 Ant-role', value: `> **Status:** ${statusIcon(st.antRole)} ${st.antRole}${roleLimit ? `\n> Limite: **${roleLimit}**` : ''}${punishDuration ? `\n> Duração: **${punishDuration}**` : ''}`, inline: true }, { name: '2️⃣ 📦 Ant-channel', value: `> **Status:** ${statusIcon(st.antChannel)} ${st.antChannel}${channelLimit ? `\n> Limite: **${channelLimit}**` : ''}${punishDuration ? `\n> Duração: **${punishDuration}**` : ''}`, inline: true }, { name: '3️⃣ 🔨 Ant-punishment', value: `> **Status:** ${statusIcon(st.antPunish)} ${st.antPunish}${punishDuration ? `\n> Duração: **${punishDuration}**` : ''}`, inline: true }, { name: '4️⃣ 🤖 Ant-bot', value: `> **Status:** ${statusIcon(st.antBot)} ${st.antBot}`, inline: true }, { name: '5️⃣ 🔗 Ant-link', value: `> **Status:** ${statusIcon(st.antLink)} ${st.antLink}${punishDuration ? `\n> Duração: **${punishDuration}**` : ''}`, inline: true }, { name: '6️⃣ 📨 Ant-spam', value: `> **Status:** ${statusIcon(st.antSpam)} ${st.antSpam}${spamLimit ? `\n> Limite: **${spamLimit}** msgs/5s` : ''}${punishDuration ? `\n> Duração: **${punishDuration}**` : ''}`, inline: true }, { name: '7️⃣ 👤 Ant-fake', value: `> **Status:** ${statusIcon(st.antFake)} ${st.antFake}\n> Idade mínima: \`${st.minAge}\``, inline: true }, { name: '8️⃣ ⚔️ Ant-ADM', value: `> **Status:** ${statusIcon(st.antAdm)} ${st.antAdm}`, inline: true })
                    .setFooter({ text: ` ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
            };
            const buildRows = (st) => {
                const roleLabel = st.antRole === 'on' ? '1️⃣ Desligar' : '1️⃣ Ligar';
                const channelLabel = st.antChannel === 'on' ? '2️⃣ Desligar' : '2️⃣ Ligar';
                const punishLabel = st.antPunish === 'on' ? '3️⃣ Desligar' : '3️⃣ Ligar';
                // rótulos usados diretamente ao construir os botões
                const botLabel = st.antBot === 'on' ? '4️⃣ Desligar' : '4️⃣ Ligar';
                const linkLabel = st.antLink === 'on' ? '5️⃣ Desligar' : '5️⃣ Ligar';
                const spamLabel = st.antSpam === 'on' ? '6️⃣ Desligar' : '6️⃣ Ligar';
                const fakeLabel = st.antFake === 'online' ? '7️⃣ Desligar' : '7️⃣ Ligar';
                const admLabel = st.antAdm === 'on' ? '8️⃣ Desligar' : '8️⃣ Ligar';
                const row1 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('defense_toggle_role').setLabel(roleLabel).setStyle(st.antRole === 'on' ? ButtonStyle.Danger : ButtonStyle.Success), new ButtonBuilder().setCustomId('defense_toggle_channel').setLabel(channelLabel).setStyle(st.antChannel === 'on' ? ButtonStyle.Danger : ButtonStyle.Success), new ButtonBuilder().setCustomId('defense_toggle_punish').setLabel(punishLabel).setStyle(st.antPunish === 'on' ? ButtonStyle.Danger : ButtonStyle.Success));
                const row2 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('defense_toggle_bot').setLabel(botLabel).setStyle(st.antBot === 'on' ? ButtonStyle.Danger : ButtonStyle.Success), new ButtonBuilder().setCustomId('defense_toggle_link').setLabel(linkLabel).setStyle(st.antLink === 'on' ? ButtonStyle.Danger : ButtonStyle.Success), new ButtonBuilder().setCustomId('defense_toggle_spam').setLabel(spamLabel).setStyle(st.antSpam === 'on' ? ButtonStyle.Danger : ButtonStyle.Success), new ButtonBuilder().setCustomId('defense_toggle_fake').setLabel(fakeLabel).setStyle(st.antFake === 'online' ? ButtonStyle.Danger : ButtonStyle.Success), new ButtonBuilder().setCustomId('defense_toggle_adm').setLabel(admLabel).setStyle(st.antAdm === 'on' ? ButtonStyle.Danger : ButtonStyle.Success));
                const row3 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('defense_config_limits').setLabel('🛠️ Configurar limites').setStyle(ButtonStyle.Primary), new ButtonBuilder().setCustomId('defense_manage_config_permission').setLabel('🛠️ Permissão de configuração').setStyle(ButtonStyle.Primary));
                return [row1, row2, row3];
            };
            const initial = await buildState();
            let msg;
            // Se já deferimos, editar a reply deferida evita Unknown interaction.
            if (interaction.deferred) {
                try {
                    // editReply sem ephemeral => mensagem pública editável
                    msg = await interaction.editReply({ embeds: [buildEmbed(initial)], components: buildRows(initial) });
                }
                catch (err) {
 
                    msg = await safeInteractionReply(interaction, { embeds: [buildEmbed(initial)], components: buildRows(initial),  ephemeral: true });
                }
            }
            else {
                msg = await safeInteractionReply(interaction, { embeds: [buildEmbed(initial)], components: buildRows(initial),  ephemeral: true });
            }
            if (!msg) {
                await safeInteractionReply(interaction, { content: 'Erro ao abrir o painel de defesa.', ephemeral: true });
                return;
            }
            
            const openerId = interaction.user.id;
            const collector = msg.createMessageComponentCollector({ time: 120_000 });
            collector.on('collect', async (i) => {
                const id = i.customId;
                // Only the user who opened the panel may interact with its buttons
                if (i.user.id !== openerId) {
                    try { if (!i.replied && !i.deferred) await i.reply({ content: 'Apenas quem abriu o painel pode usar estes botões.', ephemeral: true }); else await i.deferUpdate(); } catch (e) { }
                    return;
                }
                // Se a ação não abrir um modal, ack rapidamente para evitar
                // 'Unknown interaction' (expiração da interação). Modal flows
                // (permission/config) não devem usar deferUpdate.
                const opensModal = id === 'defense_manage_config_permission' || id === 'defense_config_limits';
                if (!opensModal) {
                    try {
                        await i.reply({ content: 'Atualizando informações...', ephemeral: true });
                    }
                    catch (err) {
                        try {
                            await i.deferUpdate();
                        }
                        catch (e) { }
                    }
                }
                const doc = await getOrCreateGuild(guildId);
                const allowedUsers = Array.isArray(doc?.defense?.allowedUsers) ? doc.defense.allowedUsers : [];
                        const toggle = async (keyName, onValue = 'on', offValue = 'off') => {
                            try {
                                const cur = (await cachedGet(keyName)) || offValue;
                                const next = cur === offValue ? onValue : offValue;
                                await setAndCache(keyName, next);
                                const verified = await db.get(keyName);
                                // Extra diagnostics: if this is a guild-scoped key, inspect guild doc directly
                                const m = String(keyName).match(/^(.*)_([0-9]{15,20})$/);
                                if (m) {
                                    const prefix = m[1];
                                    const gid = m[2];
                                    try {
                                        const mongoose = (await import('mongoose')).default;
                                        const GuildModel = mongoose.models.guild;
                                        if (GuildModel) {
                                            await GuildModel.findOne({ id: gid }).lean().exec();
                                        }
                                    }
                                    catch (e) { }
                                }
                                // also compute and log the rebuilt state to see what buildState will read
                                try {
                                    await buildState();
                                }
                                catch (e) { }
                                // defensive write: ensure kv collection has the updated value
                                try {
                                    const mongoose = (await import('mongoose')).default;
                                    const KV = mongoose.models.kv;
                                    if (KV) {
                                        await KV.findOneAndUpdate({ key: keyName }, { value: next }, { upsert: true }).exec();
                                    }
                                }
                                catch (e) { }
                                return next;
                            }
                            catch (err) { throw err; }
                            finally {
                                // Update ephemeral reply to inform the user the action finished.
                                try {
                                    await i.editReply({ content: 'Atualizado e aplicado!', ephemeral: true });
                                }
                                catch (e) {
                                    try {
                                        await i.followUp({ content: 'Atualizado e aplicado!', ephemeral: true });
                                    }
                                    catch (e) { }
                                }
                                    // Try to update the panel UI (ephemeral command reply) so the embed reflects changes.
                                    try {
                                        const st = await buildState();
                                        try {
                                            await interaction.editReply({ embeds: [buildEmbed(st)], components: buildRows(st) });
                                        }
                                        catch (e) {
                                            try { await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null); } catch (e) { }
                                        }
                                    }
                                    catch (e) { }
                                }
                        };
                if (id === 'defense_manage_config_permission') {
                    if (i.user.id !== guild.ownerId)
                        return i.reply({ content: 'Apenas a **Posse** do servidor pode gerenciar permissões.', ephemeral: true });
                    const modal = new ModalBuilder().setCustomId('defense_permission_modal').setTitle('Permissão de configuração');
                    const input = new TextInputBuilder()
                        .setCustomId('allowed')
                        .setLabel('Membros autorizados (IDs)')
                        .setStyle(TextInputStyle.Paragraph)
                        .setRequired(false)
                        .setPlaceholder(allowedUsers.join(', ').slice(0, 100));
                    modal.addComponents(new ActionRowBuilder().addComponents(input));
                    await i.showModal(modal);
                    try {
                        const submit = await i.awaitModalSubmit({ time: 120000, filter: (m) => m.user.id === i.user.id });
                        const raw = submit.fields.getTextInputValue('allowed')?.trim() || '';
                        const parsed = raw
                            .split(',')
                            .map((s) => s.trim())
                            .map((s) => {
                            const m = s.match(/^<@!?([0-9]{17,19})>$/);
                            if (m)
                                return m[1];
                            if (/^[0-9]{17,19}$/.test(s))
                                return s;
                            return null;
                        })
                            .filter(Boolean);
                        const ids = Array.from(new Set(parsed));
                        const validIds = ids.filter(id => guild.members.cache.has(id));
                        try {
                            await doc.updateOne({ $set: { 'defense.allowedUsers': validIds } });
                        }
                        catch (e) {
                            try { logger.error('[defenseall] failed updating allowedUsers', e); } catch (e2) { }
                            try { await submit.reply({ content: 'Erro ao atualizar lista de permitidos.', ephemeral: true }); } catch (e) { }
                        }
                        // Also update cache via setAndCache so cached readers see the change quickly
                        try {
                            await setAndCache(`defense_${guildId}.allowedUsers`, validIds);
                        }
                        catch (e) {
                            try { logger.debug('[defenseall] setAndCache failed', e); } catch (e2) { }
                        }
                        await submit.reply({ content: `Lista de permitidos atualizada (${validIds.length}).`, ephemeral: true });
                        const st2 = await buildState();
                        // Try multiple fallbacks to update the panel UI
                        const panelPayload = { embeds: [buildEmbed(st2)], components: buildRows(st2) };
                        const tryUpdate = async () => {
                            // prefer editing the original interaction reply if deferred
                            try {
                                if (interaction.deferred) {
                                    await interaction.editReply(panelPayload);
                                    return true;
                                }
                            }
                            catch (e) { }
                            // try stored msg (panel message)
                            try {
                                if (msg && msg.edit) {
                                    await msg.edit(panelPayload);
                                    return true;
                                }
                            }
                            catch (e) { }
                            // try the button interaction message
                            try {
                                const parent = i.message;
                                if (parent && parent.edit) {
                                    await parent.edit(panelPayload);
                                    return true;
                                }
                            }
                            catch (e) { }
                            return false;
                        };
                        try { await tryUpdate(); } catch (e) { }
                    }
                    catch { }
                    return;
                }
                // checagem geral de permissão: apenas dono do servidor ou usuários autorizados podem usar os botões de configuração
                if (i.user.id !== guild.ownerId && !(Array.isArray(allowedUsers) && allowedUsers.includes(i.user.id))) {
                    try {
                        if (!i.replied && !i.deferred) {
                            return await i.reply({ content: 'Sem permissão para alterar configurações. Peça a **Posse** do servidor para autorizar.', ephemeral: true });
                        }
                        else {
                            try { return await i.followUp({ content: 'Sem permissão para alterar configurações. Peça a **Posse** do servidor para autorizar.', ephemeral: true }); } catch (e) { try { await i.deferUpdate(); } catch (e2) { } return; }
                        }
                    }
                    catch (e) { try { await i.deferUpdate(); } catch (e2) { } return; }
                }
                if (id === 'defense_toggle_role')
                    await (async () => {
                        try {
                            // disable buttons while processing
                            try {
                                const curState = await buildState();
                                const disabledRows = buildRows(curState).map(r => {
                                    r.components = r.components.map(c => c.setDisabled ? c.setDisabled(true) : c);
                                    return r;
                                });
                                await msg.edit({ components: disabledRows }).catch(() => null);
                            }
                            catch { }
                            await toggle(`ant_delete_role_${guildId}`);
                        }
                        finally {
                            // re-enable and update UI
                            try {
                                const st = await buildState();
                                await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                            }
                            catch { }
                        }
                    })();
                else if (id === 'defense_toggle_channel')
                    await (async () => {
                        try {
                            try {
                                const curState = await buildState();
                                const disabledRows = buildRows(curState).map(r => {
                                    r.components = r.components.map(c => c.setDisabled ? c.setDisabled(true) : c);
                                    return r;
                                });
                                await msg.edit({ components: disabledRows }).catch(() => null);
                            }
                            catch { }
                            await toggle(`ant_delete_channel_${guildId}`);
                        }
                        finally {
                            try {
                                const st = await buildState();
                                await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                            }
                            catch { }
                        }
                    })();
                else if (id === 'defense_toggle_punish')
                    await (async () => {
                        try {
                            try {
                                const curState = await buildState();
                                const disabledRows = buildRows(curState).map(r => {
                                    r.components = r.components.map(c => c.setDisabled ? c.setDisabled(true) : c);
                                    return r;
                                });
                                await msg.edit({ components: disabledRows }).catch(() => null);
                            }
                            catch { }
                            await toggle(`ant_manual_ban_${guildId}`);
                        }
                        finally {
                            try {
                                const st = await buildState();
                                await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                            }
                            catch { }
                        }
                    })();
                else if (id === 'defense_toggle_link')
                    await (async () => {
                        try {
                            try {
                                const curState = await buildState();
                                const disabledRows = buildRows(curState).map(r => {
                                    r.components = r.components.map(c => c.setDisabled ? c.setDisabled(true) : c);
                                    return r;
                                });
                                await msg.edit({ components: disabledRows }).catch(() => null);
                            }
                            catch { }
                            await toggle(`ant_link_${guildId}`);
                        }
                        finally {
                            try {
                                const st = await buildState();
                                await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                            }
                            catch { }
                        }
                    })();
                else if (id === 'defense_toggle_bot')
                    await (async () => {
                        try {
                            try {
                                const curState = await buildState();
                                const disabledRows = buildRows(curState).map(r => {
                                    r.components = r.components.map(c => c.setDisabled ? c.setDisabled(true) : c);
                                    return r;
                                });
                                await msg.edit({ components: disabledRows }).catch(() => null);
                            }
                            catch { }
                            await toggle(`ant_bot_${guildId}`);
                        }
                        finally {
                            try {
                                const st = await buildState();
                                await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                            }
                            catch { }
                        }
                    })();
                else if (id === 'defense_toggle_fake')
                    await (async () => {
                        try {
                            try {
                                const curState = await buildState();
                                const disabledRows = buildRows(curState).map(r => {
                                    r.components = r.components.map(c => c.setDisabled ? c.setDisabled(true) : c);
                                    return r;
                                });
                                await msg.edit({ components: disabledRows }).catch(() => null);
                            }
                            catch { }
                            await toggle(`antfake_${guildId}`, 'online', 'offline');
                        }
                        finally {
                            try {
                                const st = await buildState();
                                await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                            }
                            catch { }
                        }
                    })();
                else if (id === 'defense_toggle_adm')
                    await (async () => {
                        try {
                            try {
                                const curState = await buildState();
                                const disabledRows = buildRows(curState).map(r => {
                                    r.components = r.components.map(c => c.setDisabled ? c.setDisabled(true) : c);
                                    return r;
                                });
                                await msg.edit({ components: disabledRows }).catch(() => null);
                            }
                            catch { }
                            await toggle(`antadm_${guildId}`);
                        }
                        finally {
                            try {
                                const st = await buildState();
                                await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                            }
                            catch { }
                        }
                    })();
                else if (id === 'defense_toggle_spam') {
                    await (async () => {
                        try {
                            try {
                                const curState = await buildState();
                                const disabledRows = buildRows(curState).map(r => {
                                    r.components = r.components.map(c => c.setDisabled ? c.setDisabled(true) : c);
                                    return r;
                                });
                                await msg.edit({ components: disabledRows }).catch(() => null);
                            }
                            catch { }
                            await toggle(`antspam_${guildId}`);
                        }
                        finally {
                            try {
                                const st = await buildState();
                                await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                            }
                            catch { }
                        }
                    })();
                }
                else if (id === 'defense_config_limits') {
                    // Modal único: limites de cargo/canal/spam, duração da punição e idade mínima (ant-fake)
                    const st = await buildState();
                    const modal1 = new ModalBuilder().setCustomId('defense_limits_modal').setTitle('Configurar limites e punição');
                    const roleLimitInput = new TextInputBuilder()
                        .setCustomId('role_limit')
                        .setLabel('Limite de cargos deletados (ex: 3, 5, 10)')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false)
                        .setPlaceholder(((st.roleLimit) || 3).toString());
                    const channelLimitInput = new TextInputBuilder()
                        .setCustomId('channel_limit')
                        .setLabel('Limite de canais deletados (ex: 3, 5, 10)')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false)
                        .setPlaceholder(((st.channelLimit) || 3).toString());
                    const spamLimitInput = new TextInputBuilder()
                        .setCustomId('spam_limit')
                        .setLabel('Limite de mensagens em 5s (ex: 3, 5, 10)')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false)
                        .setPlaceholder(((st.spamLimit) || 7).toString());
                    const punishDurationInput = new TextInputBuilder()
                        .setCustomId('punish_duration')
                        .setLabel('Tempo de punição (ex: 1d, 5m, 20s)')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false)
                        .setPlaceholder(((st.punishDuration) || '5m').toString());
                    const ageInput = new TextInputBuilder()
                        .setCustomId('idade')
                        .setLabel('Idade mínima (ex: 152d, 6m, 1y)')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false)
                        .setPlaceholder(st.minAge?.toString() || '152d');
                    modal1.addComponents(new ActionRowBuilder().addComponents(roleLimitInput), new ActionRowBuilder().addComponents(channelLimitInput), new ActionRowBuilder().addComponents(spamLimitInput), new ActionRowBuilder().addComponents(punishDurationInput), new ActionRowBuilder().addComponents(ageInput));
                    await i.showModal(modal1);
                    try {
                        const submit1 = await i.awaitModalSubmit({ time: 120000, filter: (m) => m.user.id === i.user.id });
                        const roleLimitRaw = submit1.fields.getTextInputValue('role_limit')?.trim();
                        const channelLimitRaw = submit1.fields.getTextInputValue('channel_limit')?.trim();
                        const spamLimitRaw = submit1.fields.getTextInputValue('spam_limit')?.trim();
                        const punishDurationRaw = submit1.fields.getTextInputValue('punish_duration')?.trim();
                        const idadeRaw = submit1.fields.getTextInputValue('idade')?.trim();
                        const roleLimit = roleLimitRaw && /^[0-9]+$/.test(roleLimitRaw) ? Number(roleLimitRaw) : undefined;
                        const channelLimit = channelLimitRaw && /^[0-9]+$/.test(channelLimitRaw) ? Number(channelLimitRaw) : undefined;
                        const spamLimit = spamLimitRaw && /^[0-9]+$/.test(spamLimitRaw) ? Number(spamLimitRaw) : undefined;
                        
                        if (roleLimit !== undefined) {
                            // store inside guild.defense for consistency
                            await setAndCache(`defense_${guildId}.roleLimit`, roleLimit);
                        }
                        if (channelLimit !== undefined) {
                            await setAndCache(`defense_${guildId}.channelLimit`, channelLimit);
                        }
                        if (spamLimit !== undefined) {
                            await setAndCache(`defense_${guildId}.spamLimit`, spamLimit);
                        }
                        if (punishDurationRaw) {
                            // Aceita formato como 1d, 5m, 20s e salva como string
                            if (/^[0-9]+[smhd]$/.test(punishDurationRaw)) {
                                await setAndCache(`defense_${guildId}.punishmentDuration`, punishDurationRaw);
                                
                            }
                            else {
                                await submit1.followUp({ content: 'Tempo de punição inválido. Use formato 20s, 5m ou 1d.', ephemeral: true });
                            }
                        }
                        if (idadeRaw) {
                            await setAndCache(`${key}.minAge`, idadeRaw);
                        }
                        await submit1.reply({ content: 'Limites, idade mínima e tempo de punição atualizados.', ephemeral: true });
                        const st2 = await buildState();
                        await i.message.edit({ embeds: [buildEmbed(st2)], components: buildRows(st2) }).catch(() => null);
                    }
                    catch { }
                    return;
                }
                const st = await buildState();
                // Prefer editar a mensagem do componente (se disponível). Como já
                // fizemos deferUpdate para a maioria dos casos acima, isso evita
                // Unknown interaction. Se falhar, tentamos fallback e logamos.
                try {
                    // Prefer editar a mensagem do painel (`msg`) capturada ao criar o collector.
                    if (msg && msg.edit) {
                        const edited = await msg.edit({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch((e) => { throw e; });
                        
                    }
                    else {
                        const parent = i.message;
                        if (parent?.edit) {
                            await parent.edit({ embeds: [buildEmbed(st)], components: buildRows(st) });
                        }
                        else {
                            await interaction.editReply({ embeds: [buildEmbed(st)], components: buildRows(st) }).catch(() => null);
                        }
                    }
                }
                catch (err) {

                    try {
                        await interaction.followUp({ content: 'Painel atualizado; não foi possível atualizar a interface automaticamente. Abra o painel novamente para ver as mudanças.', ephemeral: true }).catch(() => null);
                    }
                    catch (e) {

                    }
                }
            });
            collector.on('end', async () => {
                try {
                    await interaction.editReply({ components: [] });
                }
                catch { }
            });
            // removido: uso incorreto de msgRef.awaitModalSubmit; modais são tratados por interação 'i'
            return;
        }
        await interaction.reply({ content: 'Subcomando inválido.', ephemeral: true });
    }
});
