import { createCommand } from '#base';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, ModalBuilder, PermissionFlagsBits, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import { getQuickDB } from '#database/quickAdapter.js';
const db = getQuickDB();
import { safeInteractionReply } from '../../utils/discordSafe.js';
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
        const currentQuick = (await db.get(`logs_${guild.id}`)) || {};
        // Resolver chaves em pt-BR e EN (compatibilidade com dados legacy em guilds.channels)
        function resolveChannelKey(obj, key) {
            if (!obj)
                return undefined;
            // check direct
            if (obj[key])
                return obj[key];
            // english fallbacks
            const enMap = {
                mensagens: ['messages', 'edited', 'deleted', 'entrada', 'saida'],
                comandos: ['logs', 'commands'],
                tempocall: ['tempocall'],
                alteracoes: ['alteracoes'],
                invites: ['invites']
            };
            const candidates = enMap[key] || [];
            for (const c of candidates) {
                // nested logs_extra
                if (obj.logs_extra && Object.prototype.hasOwnProperty.call(obj.logs_extra, c))
                    return obj.logs_extra[c];
                if (Object.prototype.hasOwnProperty.call(obj, c))
                    return obj[c];
            }
            // special case: edited/deleted equality -> use that id
            if (key === 'mensagens') {
                if (obj.edited && obj.deleted && obj.edited === obj.deleted)
                    return obj.edited;
                if (obj.entrada && obj.saida && obj.entrada === obj.saida)
                    return obj.entrada;
            }
            return undefined;
        }

        const current = { ...currentQuick };
        // normalize mensagens
        current.mensagens = resolveChannelKey(currentQuick, 'mensagens') || resolveChannelKey(current, 'mensagens');
        const embed = new EmbedBuilder()
            .setColor('Blurple')
            .setAuthor({ name: 'Sistema de Logs', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setFooter({ text: ` ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
            .setTimestamp();
        for (const cfg of logConfigs) {
            const id = resolveChannelKey(current, cfg.key) || current[cfg.key];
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
                    await message.edit({ content: 'Nenhum canal de texto encontrado para selecionar.', embeds: [], components: [] });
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
                await message.edit({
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
                await db.set(`logs_${guild.id}.${logType}`, channelId);
                if (cfg.compositeKeys?.length) {
                    for (const k of cfg.compositeKeys) {
                        await db.set(`logs_${guild.id}.${k}`, channelId);
                    }
                }
                // Remoção dos antigos se estamos salvando entrada_saida
                // entrada/saida são unificados via 'mensagens' (compositeKeys) e não possuem seleção separada
                const ch = guild.channels.cache.get(channelId);
                const success = new EmbedBuilder()
                    .setColor('Green')
                    .setDescription(`✅ Log **${logType}** configurado para <#${ch.id}>`);
                await message.edit({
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
                    await message.edit({ content: 'Tempo esgotado para enviar o modal.', components: [] }).catch(() => null);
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
                        await db.set(`logs_modal_${guild.id}.${cfg.key}`, val);
                    }
                    else {
                        try {
                            await db.delete(`logs_modal_${guild.id}.${cfg.key}`);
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
                        await db.set(`logs_${guild.id}.${key}`, value);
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
            message.edit({ components: [] }).catch(() => null);
        });
    }
});
