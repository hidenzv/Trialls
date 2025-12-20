import { createCommand } from '#base';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, ModalBuilder, PermissionFlagsBits, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { qdb } from '#database';
import { cachedGet, setAndCache, invalidate } from '../../../database/guildCache.js';
const db = qdb;
import { safeInteractionReply } from '../../utils/discordSafe.js';
// Safe message edit helper: tries to edit message directly, fallback to fetching then editing.
async function safeMessageEdit(message, payload) {
    try {
        if (!message || !message.id)
            return null;
        try {
            return await message.edit(payload);
        }
        catch (e) {
            try {
                const ch = message.channel || (message.guild ? message.guild.channels.cache.get(message.channelId) : null);
                if (ch && ch.messages && ch.messages.fetch) {
                    const fetched = await ch.messages.fetch(message.id).catch(() => null);
                    if (fetched)
                        return await fetched.edit(payload);
                }
            }
            catch (e2) { }
        }
    }
    catch (e) { }
    return null;
}
const logConfigs = [
    { key: 'mensagens', label: 'Membros (Editadas, apagadas, entrada e saída)', description: 'Canal para registrar mensagens editadas/apagadas e entrada/saída', compositeKeys: ['editado', 'apagado', 'entrada', 'saida', 'entrada_saida'] },
    { key: 'comandos', label: 'Logs de punições (Kick, Ban, Mute e etc...)', description: 'Canal único para registrar ações de comandos (ban, unban, kick, mute, unmute, addcargo, removercargo, lock, clear)' },
    { key: 'tempocall', label: 'Log de chamadas (Entrada, saída e etc...)', description: 'Canal para registrar logs de chamadas' },
    { key: 'alteracoes', label: 'Alterações (cargos/permissões)', description: 'Canal para registrar adições/remoções de cargos e mudanças de permissões, alterações em usuarios.' },
    { key: 'invites', label: 'Convites (criados/deletados/uso)', description: 'Canal para registrar convites criados, deletados e usados' }
];
export default createCommand({
    name: 'logs',
    description: 'Configurar canais de logs do servidor',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.Administrator],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        // ----------------------------
        // LISTAGEM DO ESTADO ATUAL
        // ----------------------------
        const currentQuick = (await cachedGet(`logs_${guild.id}`)) || {};
        // Resolver "mensagens" também como agrupador de editado/apagado/entrada/saida
        const msgsId = currentQuick['mensagens']
            || (currentQuick['editado'] && currentQuick['apagado'] && currentQuick['editado'] === currentQuick['apagado'] ? currentQuick['editado'] : undefined)
            || (currentQuick['entrada'] && currentQuick['saida'] && currentQuick['entrada'] === currentQuick['saida'] ? currentQuick['entrada'] : undefined);
        const current = { ...currentQuick, mensagens: msgsId };
        const embed = new EmbedBuilder()
            .setColor('Blurple')
            .setAuthor({ name: 'Sistema de Logs', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setFooter({ text: ` ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
            .setTimestamp();
        for (const cfg of logConfigs) {
            const id = current[cfg.key];
            const ch = id ? guild.channels.cache.get(id) : null;
            embed.addFields({
                name: cfg.label,
                value: ch ? `<#${ch.id}>` : '`Não configurado`',
                inline: false
            });
        }
        const mainSelectOptions = logConfigs.map(cfg => new StringSelectMenuOptionBuilder()
            .setLabel(cfg.label.slice(0, 100))
            .setDescription(cfg.description.slice(0, 100))
            .setValue(cfg.key));
        const mainSelect = new StringSelectMenuBuilder()
            .setCustomId('setlogs_main')
            .setPlaceholder('Escolha uma categoria de log para configurar')
            .addOptions(...mainSelectOptions)
            .setMinValues(1)
            .setMaxValues(1);
        const rowMain = new ActionRowBuilder().addComponents(mainSelect);
        const btnEditAll = new ButtonBuilder()
            .setCustomId('setlogs_editall')
            .setLabel('Editar todos')
            .setStyle(ButtonStyle.Primary);
        const rowBtn = new ActionRowBuilder().addComponents(btnEditAll);
        const message = await safeInteractionReply(interaction, {
            embeds: [embed],
            components: [rowMain, rowBtn],
            fetchReply: true,
            ephemeral: true
        });
        if (!message) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar mensagem de configuração de logs.', ephemeral: true });
            return;
        }
        const collector = message.createMessageComponentCollector({
            time: 7 * 60 * 1000,
            filter: (i) => i.user.id === author.id
        });
        collector.on('collect', async (comp) => {
            // SELECT PRINCIPAL
            if (comp.customId === 'setlogs_main') {
                const logType = comp.values[0];
                const cfg = logConfigs.find(c => c.key === logType);
                await comp.deferUpdate();
                const channels = guild.channels.cache
                    .filter(ch => ch.type === ChannelType.GuildText)
                    .first(25)
                    .map(ch => new StringSelectMenuOptionBuilder().setLabel(ch.name.slice(0, 100)).setValue(ch.id));
                if (!channels.length) {
                    await safeMessageEdit(message, { content: 'Nenhum canal de texto encontrado para selecionar.', embeds: [], components: [] });
                    collector.stop();
                    return;
                }
                const selectChannel = new StringSelectMenuBuilder()
                    .setCustomId(`setlogs_selectchannel_${logType}`)
                    .setPlaceholder(`Escolha canal para ${cfg.label}`)
                    .addOptions(...channels)
                    .setMinValues(1)
                    .setMaxValues(1);
                const row = new ActionRowBuilder().addComponents(selectChannel);
                await safeMessageEdit(message, {
                    content: `Selecione o canal para **${cfg.label}**`,
                    embeds: [],
                    components: [row]
                });
                return;
            }
            // SELEÇÃO DE CANAL
            if (comp.customId.startsWith('setlogs_selectchannel_')) {
                await comp.deferUpdate();
                const logType = comp.customId.split('_')[2];
                const channelId = comp.values[0];
                const cfg = logConfigs.find(c => c.key === logType);
                // ✅ salva campo(s) específicos (QuickDB)
                await setAndCache(`logs_${guild.id}.${logType}`, channelId);
                if (cfg.compositeKeys?.length) {
                    for (const k of cfg.compositeKeys) {
                        await setAndCache(`logs_${guild.id}.${k}`, channelId);
                    }
                }
                // Remoção dos antigos se estamos salvando entrada_saida
                // entrada/saida são unificados via 'mensagens' (compositeKeys) e não possuem seleção separada
                const ch = guild.channels.cache.get(channelId);
                const success = new EmbedBuilder()
                    .setColor('Green')
                    .setDescription(`✅ Log **${logType}** configurado para <#${ch.id}>`);
                await safeMessageEdit(message, {
                    embeds: [success],
                    components: []
                });
                collector.stop();
                return;
            }
            // BOTÃO EDITAR TODOS
            if (comp.customId === 'setlogs_editall') {
                // Carrega os valores brutos previamente salvos (se houver) para pré-preencher o modal
                const rawValues = (await db.get(`logs_modal_${guild.id}`)) || {};
                const modal = new ModalBuilder()
                    .setCustomId('setlogs_modal')
                    .setTitle('Editar todos os logs');
                const rows = logConfigs.map(cfg => {
                    const input = new TextInputBuilder()
                        .setCustomId(cfg.key)
                        .setRequired(false)
                        .setLabel(cfg.label.slice(0, 45))
                        .setPlaceholder('ID do canal'.slice(0, 100))
                        .setStyle(TextInputStyle.Short);
                    // prefira o valor bruto salvo; se não houver, prefira o id configurado atual como menção
                    const raw = (rawValues && rawValues[cfg.key]) ? String(rawValues[cfg.key]) : undefined;
                    const currentId = current[cfg.key] || undefined;
                    const initial = raw ?? (currentId ? `<#${currentId}>` : undefined);
                    try {
                        if (initial)
                            input.setValue(initial);
                    }
                    catch { }
                    return new ActionRowBuilder().addComponents(input);
                });
                modal.addComponents(...rows);
                await comp.showModal(modal);
                let submit;
                try {
                    submit = await comp.awaitModalSubmit({
                        time: 120000,
                        filter: (i) => i.user.id === author.id
                    });
                }
                catch (e) {
                    // Modal expirou ou coletor terminou
                    await safeMessageEdit(message, { content: 'Tempo esgotado para enviar o modal.', components: [] }).catch(() => null);
                    collector.stop();
                    return;
                }
                // Evitar Unknown interaction: responder rápido e com segurança
                try {
                    if (!submit.deferred && !submit.replied) {
                        await submit.reply({ content: 'Processando alterações...', ephemeral: true });
                    }
                }
                catch {
                    // Se falhar, não bloquear o fluxo
                }
                const updates = {};
                for (const cfg of logConfigs) {
                    const val = submit.fields.getTextInputValue(cfg.key)?.trim();
                    // persistir o valor bruto digitado pelo usuário (mesma lógica do counters)
                    if (val) {
                        await setAndCache(`logs_modal_${guild.id}.${cfg.key}`, val);
                    }
                    else {
                        try {
                            await db.delete(`logs_modal_${guild.id}.${cfg.key}`);
                            invalidate(`logs_modal_${guild.id}.${cfg.key}`);
                        }
                        catch { }
                    }
                    if (!val)
                        continue;
                    let resolved = null;
                    if (/^\d{17,19}$/.test(val))
                        resolved = val;
                    else if (/^<#!?(\d+)>$/.test(val))
                        resolved = val.match(/^<#!?(\d+)>$/)[1];
                    else {
                        const t = guild.channels.cache.find(c => c.name.toLowerCase() === val.toLowerCase());
                        if (t)
                            resolved = t.id;
                    }
                    if (resolved) {
                        updates[cfg.key] = resolved;
                        if (cfg.compositeKeys?.length) {
                            for (const k of cfg.compositeKeys)
                                updates[k] = resolved;
                        }
                    }
                }
                // ✅ salva cada campo separadamente (QuickDB)
                    if (Object.keys(updates).length > 0) {
                        for (const [key, value] of Object.entries(updates)) {
                            await setAndCache(`logs_${guild.id}.${key}`, value);
                        }
                    }
                try {
                    if (submit.deferred) {
                        await submit.editReply({ content: 'Logs atualizados!' });
                    }
                    else if (!submit.replied) {
                        await submit.reply({ content: 'Logs atualizados!', ephemeral: true });
                    }
                    else {
                        // Já respondeu "Processando", atualiza mensagem
                        await submit.editReply({ content: 'Logs atualizados!' });
                    }
                }
                catch {
                    // Ignorar erros de interação desconhecida tardia
                }
                collector.stop();
                return;
            }
        });
        collector.on('end', () => {
            safeMessageEdit(message, { components: [] }).catch(() => null);
        });
    }
});
