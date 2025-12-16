import { createCommand } from '#base';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder, PermissionFlagsBits, TextInputBuilder, TextInputStyle } from 'discord.js';
import { qdb } from '#database';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { cachedGet, setAndCache } from '../../../database/guildCache.js';
const db = qdb;
function resolveChannelIdFromInput(guild, val) {
    if (!val)
        return null;
    val = val.trim();
    const mention = val.match(/^<#?(\d+)>?$/);
    if (mention)
        return mention[1];
    if (/^\d{17,19}$/.test(val))
        return val;
    const ch = guild.channels.cache.find((c) => c.name.toLowerCase() === val.toLowerCase());
    return ch ? ch.id : null;
}
export default createCommand({
    name: 'counters',
    description: 'Configurar contadores de membros e de call (canais e emojis)',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.Administrator],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        // Restrict command usage to bot owner for now
        if (author.id !== '405083054512668672') {
            await safeInteractionReply(interaction, { content: 'Comando temporariamente desativado.', ephemeral: true });
            return;
        }
        // mesmo intervalo usado pelos updaters de counters (em ms) — manter em sincronia
        const UPDATE_INTERVAL = 600_000; // 10 minutos
        const current = (await db.get(`counters_${guild.id}`)) || {};
        const memberChannelId = current['member'] || (await cachedGet(`membercounter_${guild.id}`));
        const voiceChannelId = current['voice'] || (await cachedGet(`countervoice_${guild.id}`));
        const memberEmojiSavedInitial = (await cachedGet(`membercounter_emoji_${guild.id}`)) || current?.member_emoji_raw || null;
        const voiceEmojiSavedInitial = (await cachedGet(`countervoice_emoji_${guild.id}`)) || current?.voice_emoji_raw || null;
        const embed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de Counters' })
            .setColor('Blurple')
            .setDescription('Configure canais e emojis para os contadores de Membros e de Membros em Call')
            .setFooter({ text: ` ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
        embed.addFields({ name: 'Contador de Membros', value: memberChannelId ? `${memberEmojiSavedInitial ? memberEmojiSavedInitial + ' ' : ''}<#${memberChannelId}>` : '`Não configurado`', inline: false });
        embed.addFields({ name: 'Contador de Membros em Call', value: voiceChannelId ? `${voiceEmojiSavedInitial ? voiceEmojiSavedInitial + ' ' : ''}<#${voiceChannelId}>` : '`Não configurado`', inline: false });
        const btnConfig = new ButtonBuilder()
            .setCustomId('counters_config')
            .setLabel('Configurar')
            .setStyle(ButtonStyle.Primary);
        // tenta aplicar um emoji padrão ao botão de configuração (prefere emoji de membro quando disponível)
        try {
            if (memberEmojiSavedInitial)
                btnConfig.setEmoji(memberEmojiSavedInitial);
            else if (voiceEmojiSavedInitial)
                btnConfig.setEmoji(voiceEmojiSavedInitial);
        }
        catch { }
        const btnSync = new ButtonBuilder()
            .setCustomId('counters_sync')
            .setLabel('🔄 Sincronizar')
            .setStyle(ButtonStyle.Secondary);
        const row = new ActionRowBuilder().addComponents(btnConfig, btnSync);
        const msg = await safeInteractionReply(interaction, { embeds: [embed], components: [row], fetchReply: true, ephemeral: true });
        if (!msg)
            return await safeInteractionReply(interaction, { content: 'Erro ao enviar mensagem.', ephemeral: true });
        const collector = msg.createMessageComponentCollector({ time: 7 * 60 * 1000, filter: (i) => i.user.id === author.id });
        collector.on('collect', async (comp) => {
            // Abrir modal único de configuração
            if (comp.customId === 'counters_config') {
                const modal = new ModalBuilder().setCustomId('counters_modal_all').setTitle('Configurar Counters');
                // carregar valores salvos para pré-preencher o modal
                const savedMemberRaw = (await db.get(`counters_${guild.id}.member_raw`)) || '';
                const savedVoiceRaw = (await db.get(`counters_${guild.id}.voice_raw`)) || '';
                const savedMemberEmojiRaw = (await db.get(`counters_${guild.id}.member_emoji_raw`)) || (await db.get(`membercounter_emoji_${guild.id}`)) || '';
                const savedVoiceEmojiRaw = (await db.get(`counters_${guild.id}.voice_emoji_raw`)) || (await db.get(`countervoice_emoji_${guild.id}`)) || '';
                let memberPrefill = savedMemberRaw || '';
                if (!memberPrefill) {
                    const id = await db.get(`membercounter_${guild.id}`);
                    if (id)
                        memberPrefill = `<#${id}>`;
                }
                let voicePrefill = savedVoiceRaw || '';
                if (!voicePrefill) {
                    const id = await db.get(`countervoice_${guild.id}`);
                    if (id)
                        voicePrefill = `<#${id}>`;
                }
                const inMemberChannel = new TextInputBuilder().setCustomId('member_channel').setLabel('Canal de Membros (ID)').setPlaceholder('ID do canal').setStyle(TextInputStyle.Short).setRequired(true);
                const inVoiceChannel = new TextInputBuilder().setCustomId('voice_channel').setLabel('Canal de Membros em Call (ID)').setPlaceholder('ID do canal').setStyle(TextInputStyle.Short).setRequired(true);
                const inMemberEmoji = new TextInputBuilder().setCustomId('member_emoji').setLabel('Emoji para Membros (opcional)').setPlaceholder('Ex: 🤍').setStyle(TextInputStyle.Short).setRequired(false);
                const inVoiceEmoji = new TextInputBuilder().setCustomId('voice_emoji').setLabel('Emoji para Membros em Call (opcional)').setPlaceholder('Ex: 🔊').setStyle(TextInputStyle.Short).setRequired(false);
                // aplicar valores existentes quando disponíveis (setValue)
                try {
                    if (memberPrefill)
                        inMemberChannel.setValue(String(memberPrefill).slice(0, 4000));
                }
                catch { }
                try {
                    if (voicePrefill)
                        inVoiceChannel.setValue(String(voicePrefill).slice(0, 4000));
                }
                catch { }
                try {
                    if (savedMemberEmojiRaw)
                        inMemberEmoji.setValue(String(savedMemberEmojiRaw).slice(0, 4000));
                }
                catch { }
                try {
                    if (savedVoiceEmojiRaw)
                        inVoiceEmoji.setValue(String(savedVoiceEmojiRaw).slice(0, 4000));
                }
                catch { }
                modal.addComponents(new ActionRowBuilder().addComponents(inMemberChannel), new ActionRowBuilder().addComponents(inVoiceChannel), new ActionRowBuilder().addComponents(inMemberEmoji), new ActionRowBuilder().addComponents(inVoiceEmoji));
                await comp.showModal(modal);
                let submit;
                try {
                    submit = await comp.awaitModalSubmit({ time: 120_000, filter: (i) => i.user.id === author.id });
                }
                catch (e) {
                    await msg.edit({ content: 'Tempo esgotado para enviar o modal.', components: [] }).catch(() => null);
                    collector.stop();
                    return;
                }
                try {
                    if (!submit.deferred && !submit.replied)
                        await submit.reply({ content: 'Processando...', ephemeral: true });
                }
                catch { }
                // Ler todos os campos, defensivamente
                let memberVal;
                let voiceVal;
                let memberEmojiVal;
                let voiceEmojiVal;
                try {
                    memberVal = submit.fields.getTextInputValue('member_channel')?.trim();
                }
                catch {
                    memberVal = undefined;
                }
                try {
                    voiceVal = submit.fields.getTextInputValue('voice_channel')?.trim();
                }
                catch {
                    voiceVal = undefined;
                }
                try {
                    memberEmojiVal = submit.fields.getTextInputValue('member_emoji')?.trim();
                }
                catch {
                    memberEmojiVal = undefined;
                }
                try {
                    voiceEmojiVal = submit.fields.getTextInputValue('voice_emoji')?.trim();
                }
                catch {
                    voiceEmojiVal = undefined;
                }
                // Salvar strings brutas (atualiza cache também)
                await setAndCache(`counters_${guild.id}.member_raw`, memberVal || '');
                await setAndCache(`counters_${guild.id}.voice_raw`, voiceVal || '');
                if (memberEmojiVal)
                    await setAndCache(`counters_${guild.id}.member_emoji_raw`, memberEmojiVal);
                if (voiceEmojiVal)
                    await setAndCache(`counters_${guild.id}.voice_emoji_raw`, voiceEmojiVal);
                // Resolver canais
                const resolvedMember = resolveChannelIdFromInput(guild, memberVal || '');
                const resolvedVoice = resolveChannelIdFromInput(guild, voiceVal || '');
                if (!resolvedMember || !resolvedVoice) {
                    await submit.editReply({ content: '❌ Não foi possível resolver um dos canais informados. Verifique IDs', ephemeral: true }).catch(() => null);
                    collector.stop();
                    return;
                }
                await setAndCache(`membercounter_${guild.id}`, resolvedMember);
                await setAndCache(`countervoice_${guild.id}`, resolvedVoice);
                // Salvar emojis apenas se não forem emojis customizados do Discord
                if (memberEmojiVal && !/^<a?:\w+:\d+>$/.test(memberEmojiVal))
                    await setAndCache(`membercounter_emoji_${guild.id}`, memberEmojiVal);
                if (voiceEmojiVal && !/^<a?:\w+:\d+>$/.test(voiceEmojiVal))
                    await setAndCache(`countervoice_emoji_${guild.id}`, voiceEmojiVal);
                await submit.editReply({ content: `✅ Configurações atualizadas. Membros: <#${resolvedMember}>, Call: <#${resolvedVoice}>`, ephemeral: true }).catch(() => null);
                // Atualizar embed do painel imediatamente
                try {
                    const memberEmojiSaved = (await cachedGet(`membercounter_emoji_${guild.id}`)) || memberEmojiVal || null;
                    const voiceEmojiSaved = (await cachedGet(`countervoice_emoji_${guild.id}`)) || voiceEmojiVal || null;
                    const { EmbedBuilder } = await import('discord.js');
                    const updatedEmbed = new EmbedBuilder()
                        .setAuthor({ name: 'Sistema de Counters' })
                        .setColor('Blurple')
                        .setDescription('Configure canais e emojis para os contadores de Membros e de Membros em Call')
                        .setFooter({ text: ` ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
                    updatedEmbed.addFields({ name: 'Contador de Membros', value: memberEmojiSaved ? `${memberEmojiSaved} <#${resolvedMember}>` : `<#${resolvedMember}>`, inline: false });
                    updatedEmbed.addFields({ name: 'Contador de Membros em Call', value: voiceEmojiSaved ? `${voiceEmojiSaved} <#${resolvedVoice}>` : `<#${resolvedVoice}>`, inline: false });
                    // atualiza também o emoji do botão de configurar, preferindo o emoji de membro
                    if (memberEmojiSaved)
                        try {
                            btnConfig.setEmoji(memberEmojiSaved);
                        }
                        catch { }
                    else if (voiceEmojiSaved)
                        try {
                            btnConfig.setEmoji(voiceEmojiSaved);
                        }
                        catch { }
                    await msg.edit({ embeds: [updatedEmbed], components: [row] }).catch(() => null);
                }
                catch (e) { }
                // Tentar renomear canais imediatamente
                try {
                    const chMember = guild.channels.cache.get(resolvedMember);
                    if (chMember && typeof chMember.setName === 'function') {
                        const emoji = (await cachedGet(`membercounter_emoji_${guild.id}`)) || memberEmojiVal || '🤍';
                        const memberCount = guild.memberCount ?? 0;
                        await chMember.setName(`${emoji}・Membros: ${memberCount.toLocaleString()}`).catch(() => null);
                    }
                }
                catch { }
                try {
                    const chVoice = guild.channels.cache.get(resolvedVoice);
                    if (chVoice && typeof chVoice.setName === 'function') {
                        const voiceChannels = guild.channels.cache.filter((c) => c.type === 2);
                        let count = 0;
                        for (const [, vc] of voiceChannels)
                            count += vc.members?.size || 0;
                        const emoji = (await cachedGet(`countervoice_emoji_${guild.id}`)) || voiceEmojiVal || '🔊';
                        await chVoice.setName(`${emoji}・Total em call: ${count}`).catch(() => null);
                    }
                }
                catch { }
                // mantem collector ativo para sincronizações adicionais
                return;
            }
            // Sincronizar: atualiza embed e tenta renomear canais com os valores atuais do DB
            if (comp.customId === 'counters_sync') {
                try {
                    const memberIdSaved = (await db.get(`membercounter_${guild.id}`)) || (await db.get(`counters_${guild.id}`))?.member || null;
                    const voiceIdSaved = (await db.get(`countervoice_${guild.id}`)) || (await db.get(`counters_${guild.id}`))?.voice || null;
                    const memberEmojiSaved = (await db.get(`membercounter_emoji_${guild.id}`)) || (await db.get(`counters_${guild.id}`))?.member_emoji_raw || null;
                    const voiceEmojiSaved = (await db.get(`countervoice_emoji_${guild.id}`)) || (await db.get(`counters_${guild.id}`))?.voice_emoji_raw || null;
                    const { EmbedBuilder } = await import('discord.js');
                    // calcular previews dos nomes dos canais (emoji + contagem) para visualização
                    let memberPreview = '`Não configurado`';
                    if (memberIdSaved) {
                        const memberCount = guild.memberCount ?? 0;
                        const emoji = memberEmojiSaved || '🤍';
                        memberPreview = `${emoji}・Membros: ${memberCount.toLocaleString()}`;
                    }
                    let voicePreview = '`Não configurado`';
                    if (voiceIdSaved) {
                        const voiceChannels = guild.channels.cache.filter((c) => c.type === 2);
                        let count = 0;
                        for (const [, vc] of voiceChannels)
                            count += vc.members?.size || 0;
                        const emoji = voiceEmojiSaved || '🔊';
                        voicePreview = `${emoji}・Total em call: ${count}`;
                    }
                    const updatedEmbed = new EmbedBuilder()
                        .setAuthor({ name: 'Sistema de Counters' })
                        .setColor('Blurple')
                        .setDescription('Visualização — como os nomes dos canais ficarão após a sincronização');
                    updatedEmbed.addFields({ name: 'Contador de Membros (preview)', value: memberPreview, inline: false });
                    updatedEmbed.addFields({ name: 'Contador de Membros em Call (preview)', value: voicePreview, inline: false });
                    // atualiza o botão de configurar com emoji salvo
                    if (memberEmojiSaved)
                        try {
                            btnConfig.setEmoji(memberEmojiSaved);
                        }
                        catch { }
                    else if (voiceEmojiSaved)
                        try {
                            btnConfig.setEmoji(voiceEmojiSaved);
                        }
                        catch { }
                    await msg.edit({ embeds: [updatedEmbed], components: [row] }).catch(() => null);
                    // renomear canais se possível
                    if (memberIdSaved) {
                        try {
                            const ch = guild.channels.cache.get(memberIdSaved);
                            if (ch && typeof ch.setName === 'function') {
                                const emoji = memberEmojiSaved || '🤍';
                                const memberCount = guild.memberCount ?? 0;
                                await ch.setName(`${emoji}・Membros: ${memberCount.toLocaleString()}`).catch(() => null);
                            }
                        }
                        catch { }
                    }
                    if (voiceIdSaved) {
                        try {
                            const ch = guild.channels.cache.get(voiceIdSaved);
                            if (ch && typeof ch.setName === 'function') {
                                const voiceChannels = guild.channels.cache.filter((c) => c.type === 2);
                                let count = 0;
                                for (const [, vc] of voiceChannels)
                                    count += vc.members?.size || 0;
                                const emoji = voiceEmojiSaved || '🔊';
                                await ch.setName(`${emoji}・Total em call: ${count}`).catch(() => null);
                            }
                        }
                        catch { }
                    }
                    // desabilitar botão de sync por um cooldown igual ao intervalo de atualização
                    try {
                        btnSync.setDisabled(true);
                        await msg.edit({ components: [row] }).catch(() => null);
                    }
                    catch { }
                    try {
                        await comp.reply({ content: '✅ Sincronização concluída. Botão desabilitado por 10 minutos.', ephemeral: true });
                    }
                    catch { }
                    // reabilitar o botão após o intervalo (tenta editar a mensagem; falha silenciosamente se expirada)
                    setTimeout(async () => {
                        try {
                            btnSync.setDisabled(false);
                            await msg.edit({ components: [row] }).catch(() => null);
                        }
                        catch { }
                    }, UPDATE_INTERVAL);
                }
                catch (e) {
                    try {
                        await comp.reply({ content: '❌ Erro ao sincronizar.', ephemeral: true });
                    }
                    catch { }
                }
                return;
            }
        });
        collector.on('end', () => { msg.edit({ components: [] }).catch(() => null); });
    }
});
