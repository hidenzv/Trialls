import { createEvent } from '#base';
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, ModalBuilder, TextInputBuilder, TextInputStyle, EmbedBuilder, ChannelType, PermissionsBitField, } from 'discord.js';
import { qdb } from '#database';
import { setAndCache } from '../../../database/guildCache.js';
import { db as mongoDb, mongoEnabled } from '../../../database/index.js';
import { safeSend, safeAddMember, safeCreateThread, safeFetchThreads, safeFetchMessages, safeFetchMessage, hasChannelPermissions } from '../../utils/discordSafe.js';
const db = qdb;
// Helpers to read/write the tickets panel using Mongo as primary when available
async function readPanelByGuild(guildId) {
    const keys = getGuildKeys(guildId);
    try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
            const doc = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null);
            if (doc && doc.ticketsPanel)
                return doc.ticketsPanel;
        }
    }
    catch (e) { }
    try {
        return await db.get(keys.panel) || {};
    }
    catch (e) { return {}; }
}

async function writePanelByGuild(guildId, panelObj) {
    try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
            await mongoDb.guilds.updateOne({ id: guildId }, { $set: { ticketsPanel: panelObj } }, { upsert: true }).catch(() => null);
        }
    }
    catch (e) { }
}
// Helpers for tickets functions list (Mongo-primary)
async function readFunctionsByGuild(guildId) {
    try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
            const g = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null) || {};
            return Array.isArray(g.ticketsFunctions) ? g.ticketsFunctions : [];
        }
    }
    catch (e) { }
    return [];
}

async function writeFunctionsByGuild(guildId, list) {
    try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
            await mongoDb.guilds.updateOne({ id: guildId }, { $set: { ticketsFunctions: Array.isArray(list) ? list : [] } }, { upsert: true }).catch(() => null);
        }
    }
    catch (e) { }
}
// Cache simples em memória para tickets abertos: key = `${guildId}:${userId}` -> threadId
const openTicketCache = new Map();
function isStaff(member, panel) {
    try {
        if (!member)
            return false;
        const adminRole = panel?.adminRoleId;
        const supportRole = panel?.supportRoleId;
        const staffRoles = Array.isArray(panel?.staffRoles) ? panel.staffRoles : null;
        if (staffRoles && Array.isArray(staffRoles)) {
            for (const id of staffRoles) {
                if (id && member.roles?.cache?.has && member.roles.cache.has(id))
                    return true;
            }
        }
        if (adminRole && member.roles?.cache?.has && member.roles.cache.has(adminRole))
            return true;
        if (supportRole && member.roles?.cache?.has && member.roles.cache.has(supportRole))
            return true;
        if (member.permissions && member.permissions.has && member.permissions.has(PermissionsBitField.Flags.Administrator))
            return true;
        return false;
    }
    catch (e) {
        return false;
    }
}
async function getThreadOpener(thread) {
    try {
        if (!thread || !thread.id)
            return null;
        if (mongoEnabled && mongoDb && mongoDb.ticketsOpeners) {
            const doc = await mongoDb.ticketsOpeners.findOne({ _id: thread.id }).catch(() => null);
            if (doc && doc.opener)
                return doc.opener;
            return null;
        }
        // fallback to quickdb
        try {
            const opener = await db.get(`tickets_opener_${thread.id}`);
            return opener || null;
        }
        catch (e) {
            return null;
        }
    }
    catch (e) {
        return null;
    }
}
function resolveColor(c) {
    const fallback = 0x5865F2;
    try {
        if (typeof c === 'number') {
            if (c >= 0 && c <= 0xFFFFFF)
                return c;
            return fallback;
        }
        if (typeof c === 'string') {
            const s = c.trim();
            const hex = s.startsWith('#') ? s.slice(1) : s;
            if (/^[0-9a-fA-F]{6}$/.test(hex))
                return parseInt(hex, 16);
            return fallback;
        }
    }
    catch (e) { }
    return fallback;
}
// Normaliza e valida entrada de emoji do modal.
// Aceita:
// - Emoji unicode (ex: 😊) -> retorna a string original
// - Menção custom (<:name:id> ou <a:name:id>) -> verifica via client.emojis.fetch(id) e retorna `<:name:id>` normalizado
// - ID puro (1234567890) -> tenta fetch e retorna `<:name:id>` se existir
// Retorna null se inválido.
async function normalizeEmojiInput(raw, interaction) {
    if (!raw || !raw.toString)
        return null;
    const s = raw.toString().trim();
    if (!s)
        return null;
    // Format: <:name:id> or <a:name:id>
    let m = s.match(/^<(a?):([^:>]+):(\d+)>$/);
    if (m) {
        const animated = !!m[1];
        const name = m[2];
        const id = m[3];
        // try to fetch for canonical name, but accept even if fetch fails
        try {
            const e = await interaction.client.emojis.fetch(id).catch(() => null);
            if (e)
                return `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
        }
        catch (e) { }
        return `<${animated ? 'a' : ''}:${name}:${id}>`;
    }
    // Format: name:id (no angle brackets)
    m = s.match(/^([^:>]+):(\d+)$/);
    if (m) {
        const name = m[1];
        const id = m[2];
        try {
            const e = await interaction.client.emojis.fetch(id).catch(() => null);
            if (e)
                return `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
        }
        catch (e) { }
        return `<:${name}:${id}>`;
    }
    // Format: id only
    if (/^\d{2,}$/.test(s)) {
        const id = s;
        try {
            const e = await interaction.client.emojis.fetch(id).catch(() => null);
            if (e)
                return `<${e.animated ? 'a' : ''}:${e.name}:${e.id}>`;
        }
        catch (e) { }
        return `<:emoji:${id}>`;
    }
    // assume unicode / plain emoji string
    return s;
}
function getGuildKeys(guildId) {
    return {
        panel: `tickets_panel_${guildId}`,
        functions: `tickets_functions_${guildId}`,
        logs: `tickets_logs_${guildId}`,
    };
}
async function safeReply(interaction, options) {
    try {
        if (!interaction || typeof interaction !== 'object')
            return null;
        if (!interaction.replied && !interaction.deferred)
            return await interaction.reply(options);
        return await interaction.followUp(options);
    }
    catch (e) {
        return null;
    }
}
async function buildPanelComponents(guildId) {
    const keys = getGuildKeys(guildId);
    let functions = [];
    try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
            const g = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null) || {};
            functions = Array.isArray(g.ticketsFunctions) ? g.ticketsFunctions : [];
        }
    }
    catch (e) { functions = []; }
    // Limite máximo de 5 funções (apenas para exibição)
    const validFunctions = functions.filter(f => typeof f?.nome === 'string' && f.nome.trim().length > 0);
    const displayFunctions = validFunctions.slice(0, 5);
    const select = new StringSelectMenuBuilder()
        .setCustomId('ticket_select')
        .setPlaceholder(displayFunctions.length ? 'Selecione uma função' : 'Nenhuma função configurada. Use “Adicionar função”.')
        .setMinValues(1)
        .setMaxValues(1)
        .setDisabled(displayFunctions.length === 0);
    if (displayFunctions.length) {
        const seen = new Set();
        for (const f of displayFunctions) {
            const nome = f.nome.trim();
            const value = `ticket:${nome}`;
            if (seen.has(value))
                continue;
            seen.add(value);
            const opt = new StringSelectMenuOptionBuilder().setLabel(nome).setValue(value);
            const desc = typeof f?.pre === 'string' ? f.pre.slice(0, 100) : '';
            if (desc.length > 0)
                opt.setDescription(desc);
            // Se a função tiver emoji configurado, tentar aplicar na opção do select.
            try {
                const rawEmoji = typeof f?.emoji === 'string' ? f.emoji.trim() : '';
                if (rawEmoji) {
                    // Parse saved normalized forms like `<:name:id>` or `<a:name:id>` or fallback to unicode.
                    const m = rawEmoji.match(/^<(a?):([^:>]+):(\d+)>$/);
                    if (m) {
                        const animated = !!m[1];
                        const name = m[2];
                        const id = m[3];
                        opt.setEmoji({ id: id, name: name, animated: animated });
                    }
                    else if (/^<:emoji:(\d+)>$/.test(rawEmoji)) {
                        // case where we stored `<:emoji:id>` fallback
                        const mm = rawEmoji.match(/^<:emoji:(\d+)>$/);
                        if (mm)
                            opt.setEmoji({ id: mm[1] });
                    }
                    else {
                        // assume unicode
                        opt.setEmoji(rawEmoji);
                    }
                }
            }
            catch (e) { }
            select.addOptions(opt);
        }
    }
    else {
        select.addOptions(new StringSelectMenuOptionBuilder().setLabel('Nenhuma função configurada').setValue('ticket:none').setDescription('Adicione funções no painel'));
        select.setDisabled(true);
    }
    // Botões administrativos (restaurados). Observação: máximo 5 componentes por ActionRow.
    const adminRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_panel_config').setLabel('Definir aparência do painel').setStyle(ButtonStyle.Primary), new ButtonBuilder().setCustomId('ticket_panel_roles').setLabel('Configurar cargos').setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId('ticket_panel_roles_quick').setLabel('Configurar 3 cargos').setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId('ticket_panel_add').setLabel('Adicionar função').setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId('ticket_panel_edit').setLabel('Editar funções').setStyle(ButtonStyle.Secondary));
    const adminRow2 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_panel_remove').setLabel('Remover função').setStyle(ButtonStyle.Danger));
    const userRow = new ActionRowBuilder().addComponents(select);
    const postRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_panel_post').setLabel('Postar mensagem').setStyle(ButtonStyle.Primary));
    return { userRow, adminRow, adminRow2, postRow };
}

async function updatePublishedPanelIfExists(guildId, interaction) {
    try {
        // debug log removed
        const keys = getGuildKeys(guildId);
        const panel = await readPanelByGuild(guildId) || {};
        const panelMsgId = panel.messageId;
        const channelId = panel.channelId;
        if (panelMsgId && channelId && interaction && interaction.guild) {
            const channel = interaction.guild.channels.cache.get(channelId) || await interaction.guild.channels.fetch(channelId).catch(() => null);
            if (channel && channel.isTextBased && channel.isTextBased()) {
                const msg = await safeFetchMessage(channel, panelMsgId) || await channel.messages.fetch(panelMsgId).catch(() => null);
                if (msg) {
                    const embed = await buildPanelEmbed(guildId, interaction?.client);
                    const { userRow } = await buildPanelComponents(guildId);
                    // debug log removed
                    await msg.edit({ embeds: [embed], components: [userRow] }).catch(() => null);
                }
            }
        }
    }
    catch (e) { /* ignore errors updating external message */ }
}
async function buildPanelEmbed(guildId, client) {
    const keys = getGuildKeys(guildId);
    const panel = await readPanelByGuild(guildId) || {};
    const embed = new EmbedBuilder()
        .setTitle(panel.titulo || 'Central de Atendimento | Tickets')
        .setDescription(panel.descricao || 'Abra um ticket pelo menu abaixo.')
        .setColor(resolveColor(panel.cor));
    // Banner padrão se não for URL válida
    if (panel.banner && typeof panel.banner === 'string' && panel.banner.startsWith('http')) {
        embed.setImage(panel.banner);
    }
    else {
        embed.setImage(null);
    }
    // NOTE: Do not append functions list into the public embed description.
    // Functions are shown in the select menu; keep the embed as title/description/banner only.
    return embed;
}
async function openThreadAndControls(interaction, selectedValue) {
    const channel = interaction.channel;
    if (!channel || channel.type !== ChannelType.GuildText) {
        await safeReply(interaction, { content: 'Abra o ticket em um canal de texto.', ephemeral: true });
        return;
    }
    // Buscar cargos admin/suporte salvos
    const keys = getGuildKeys(interaction.guildId);
    let panel = await readPanelByGuild(interaction.guildId) || {};
    // Criar thread privada
    const threadName = selectedValue?.toString().startsWith('ticket:') ? selectedValue.toString().slice('ticket:'.length) : selectedValue;
    // Verificação rápida usando cache em memória
    try {
        const cacheKey = `${interaction.guildId}:${interaction.user.id}`;
        const existing = openTicketCache.get(cacheKey);
        if (existing) {
            await safeReply(interaction, { content: `Você já possui um ticket aberto: <#${existing}>`, ephemeral: true });
            return;
        }
    }
    catch (e) {
        // ignore cache errors e continue verificação por threads
    }
    // Se cache não indicou ticket aberto, varrer threads e tentar extrair o ID do nome da thread
    try {
        const fetched = await safeFetchThreads(channel) || await channel.threads.fetch().catch(() => new Map());
        for (const t of fetched.values()) {
            if (!t.name || typeof t.name !== 'string')
                continue;
            if (!t.name.toLowerCase().startsWith('ticket-'))
                continue;
            if (t.archived)
                continue;
            // tentar extrair um ID do nome da thread (números longos no final, ex: ... • 14044...)
            const match = t.name.match(/(\d{16,20})/g);
            const possibleId = match ? match[match.length - 1] : null;
            if (possibleId && possibleId === interaction.user.id) {
                // preencher cache para evitar buscas futuras
                try {
                    openTicketCache.set(`${interaction.guildId}:${interaction.user.id}`, t.id);
                }
                catch (e) { }
                await safeReply(interaction, { content: `Você já possui um ticket aberto: <#${t.id}>`, ephemeral: true });
                return;
            }
            // fallback: se não encontramos ID por nome, podemos ainda tentar verificar membership
            try {
                const member = await t.members.fetch(interaction.user.id).catch(() => null);
                if (member) {
                    try {
                        openTicketCache.set(`${interaction.guildId}:${interaction.user.id}`, t.id);
                    }
                    catch (e) { }
                    await safeReply(interaction, { content: `Você já possui um ticket aberto: <#${t.id}>`, ephemeral: true });
                    return;
                }
            }
            catch (e) { }
        }
    }
    catch (e) {
        // ignore fetch errors e prossiga criação
    }
    // Use o ID do usuário que abriu o ticket no nome da thread (não usar número sequencial)
    const threadLabel = `${threadName}`;
    // Gerar e persistir um ID aleatório para o ticket (ex: ABC123).
    // Prioriza MongoDB como fonte autoritativa; usa `qdb` como fallback.
    let ticketNumber = null;
    function makeTicketCode() {
        const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        const pick = (s, n) => Array.from({ length: n }).map(() => s[Math.floor(Math.random() * s.length)]).join('');
        const l = pick(letters, 3);
        const nums = pick('0123456789', 3);
        return `${l}${nums}`;
    }
    try {
        if (mongoEnabled && mongoDb && mongoDb.ticketsNumbers) {
            // tentar gerar um código único (até 10 tentativas)
            let tries = 0;
            let code = null;
            while (tries < 10) {
                const candidate = makeTicketCode();
                const exists = await mongoDb.ticketsNumbers.findOne({ number: candidate }).catch(() => null);
                if (!exists) { code = candidate; break; }
                tries++;
            }
            if (!code) code = makeTicketCode();
            ticketNumber = code;
            await mongoDb.ticketsNumbers.updateOne({ _id: `pending:${interaction.guildId}:${Date.now()}:${Math.random()}` }, { $set: { guildId: interaction.guildId, number: ticketNumber } }, { upsert: true }).catch(() => null);
            // Note: we'll associate the code to the thread.id after thread is created (db mapping below)
            //console.log(`[tickets] generated mongo ticket code for guild=${interaction.guildId} -> ${ticketNumber}`);
        }
        else {
            // fallback: generate code and store in qdb mapping after thread created
            ticketNumber = makeTicketCode();
            //console.log(`[tickets] generated fallback ticket code for guild=${interaction.guildId} -> ${ticketNumber}`);
        }
    }
    catch (e) {
        ticketNumber = null;
    }
    // Verificar permissões do bot no canal antes de criar thread
    if (!hasChannelPermissions(channel, [PermissionsBitField.Flags.SendMessages, PermissionsBitField.Flags.CreatePrivateThreads])) {
        await safeReply(interaction, { content: 'O bot não tem permissões necessárias neste canal (Enviar Mensagens / Criar Threads Privadas).', ephemeral: true });
        return;
    }
    const thread = await safeCreateThread(channel, {
        name: `ticket-${threadLabel}-${interaction.user.id}`,
        autoArchiveDuration: 1440,
        type: ChannelType.PrivateThread
    });
    if (!thread) {
        await safeReply(interaction, { content: 'Falha ao criar a thread do ticket. Tente novamente mais tarde.', ephemeral: true });
        return;
    }
    // Adicionar usuário e cargos staff à thread
    // Tentar adicionar o usuário com captura de erros (evita Missing Access)
    try {
        if (hasChannelPermissions(channel, PermissionsBitField.Flags.ManageThreads)) {
            await safeAddMember(thread, interaction.user.id);
        }
        else {
            // sem permissão para gerenciar threads: pular adição de membros, apenas avisar staff se necessário
        }
    }
    catch (e) { }
    // Observação: não adicionamos automaticamente todos os membros das roles aqui,
    // apenas adicionamos o opener ao thread para garantir que ele tenha acesso.
    // As roles configuradas seguem sendo mencionadas na mensagem inicial.
    // Persiste quem abriu o ticket (útil para checagens em múltiplas instâncias)
    try {
        if (mongoEnabled && mongoDb && mongoDb.ticketsOpeners) {
            await mongoDb.ticketsOpeners.updateOne({ _id: thread.id }, { $set: { guildId: interaction.guildId, opener: interaction.user.id } }, { upsert: true }).catch(() => null);
        }
        else {
            try { await db.set(`tickets_opener_${thread.id}`, interaction.user.id).catch(() => null); } catch (e) { }
        }
    }
    catch (e) { }
    // Persistir mapping thread.id -> ticketNumber in QuickDB local (se disponível)
    try {
        if (ticketNumber !== null) {
            const mapKey = `tickets_number:${thread.id}`;
            await db.set(mapKey, ticketNumber).catch(() => null);
            //console.log(`[tickets] saved mapping ${mapKey} -> ${ticketNumber}`);
            // write legacy key as well for compatibility (legacy kept as underscore)
            try { await db.set(`ticket_number_${thread.id}`, ticketNumber).catch(() => null); } catch (e) { }
        }
    }
    catch (e) { }
    // Persistimos apenas o opener (ID do usuário) — não armazenamos número sequencial.
    const adminRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_admin_notify').setLabel('Notificar').setStyle(ButtonStyle.Primary), new ButtonBuilder().setCustomId('ticket_admin_rename').setLabel('Renomear').setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId('ticket_admin_delete_save').setLabel('Deletar e Salvar').setStyle(ButtonStyle.Danger));
    // Monta as menções de cargos
    let mentionStr = '';
    // panel já está definido acima — prioriza mentionRoles, depois staffRoles, depois admin/support
    let mentionRoleIds = [];
    if (Array.isArray(panel.mentionRoles) && panel.mentionRoles.length > 0) {
        mentionRoleIds = panel.mentionRoles.slice();
        mentionStr = mentionRoleIds.map((id) => `<@&${id}>`).join(' ');
    }
    else if (Array.isArray(panel.staffRoles) && panel.staffRoles.length > 0) {
        mentionRoleIds = panel.staffRoles.slice();
        mentionStr = mentionRoleIds.map((id) => `<@&${id}>`).join(' ');
    }
    else {
        const ids = [];
        if (panel.adminRoleId)
            ids.push(panel.adminRoleId);
        if (panel.supportRoleId)
            ids.push(panel.supportRoleId);
        mentionRoleIds = ids;
        if (ids.length)
            mentionStr = ids.map((id) => `<@&${id}>`).join(' ');
    }
    // Busca dados da função selecionada e monta a embed da thread usando apenas a "pre" e banner da função
    const funcs = await readFunctionsByGuild(interaction.guildId) || [];
    const funcName = threadName?.toString() || '';
    const funcItem = funcs.find(f => typeof f?.nome === 'string' && f.nome.trim().toLowerCase() === funcName.toLowerCase());
    let threadEmbed;
    if (funcItem) {
        threadEmbed = new EmbedBuilder()
            .setTitle(funcItem.nome || 'Atendimento')
            // A descrição da embed deve usar o campo 'desc' (Descrição completa).
            // 'pre' (pré-descrição) é usada apenas no select como resumo.
            .setDescription(funcItem.desc || funcItem.pre || '')
            .setColor(resolveColor(panel?.cor));
        if (funcItem.banner && typeof funcItem.banner === 'string' && funcItem.banner.startsWith('http'))
            threadEmbed.setImage(funcItem.banner);
        // Footer com ícone do servidor, nome e data/hora atual
        try {
            const guildName = interaction.guild?.name || '';
            const guildIcon = interaction.guild?.iconURL?.() || undefined;
            threadEmbed.setFooter({ text: `${guildName} • ${new Date().toLocaleString()}`, iconURL: guildIcon });
        }
        catch (e) { }
    }
    else {
        threadEmbed = new EmbedBuilder()
            .setTitle('Atendimento')
            .setDescription(panel?.descricao || 'Abra um ticket pelo menu abaixo.')
            .setColor(resolveColor(panel?.cor));
        if (panel?.banner && typeof panel.banner === 'string' && panel.banner.startsWith('http'))
            threadEmbed.setImage(panel.banner);
        try {
            const guildName = interaction.guild?.name || '';
            const guildIcon = interaction.guild?.iconURL?.() || undefined;
            threadEmbed.setFooter({ text: `${guildName} • ${new Date().toLocaleString()}`, iconURL: guildIcon });
        }
        catch (e) { }
    }
    // Envia a mensagem inicial mencionando explicitamente os cargos via allowedMentions
    await safeSend(thread, { content: mentionStr.trim(), embeds: [threadEmbed], components: [adminRow], allowedMentions: { roles: mentionRoleIds } });
    // Salva no cache que o usuário abriu um ticket
    try {
        const cacheKey = `${interaction.guildId}:${interaction.user.id}`;
        openTicketCache.set(cacheKey, thread.id);
    }
    catch (e) { }
    // Envia mensagem pequena de saudação/instrução dentro da thread
    try {
        const panelData = await readPanelByGuild(interaction.guildId) || {};
        const codeLine = ticketNumber ? `\n\nO ID do seu ticket é **${ticketNumber}**. Guarde este código para futuras referências.` : '';
        const smallEmbed = new EmbedBuilder()
            .setDescription(`Olá, <@${interaction.user.id}>.${codeLine}`)
            .setColor(resolveColor(panelData.cor))
            .setFooter({ text: 'Por favor, aguarde enquanto um membro da nossa equipe venha lhe atender.' });
        await safeSend(thread, { embeds: [smallEmbed] });
        // also send a short plain message to emphasize the ticket code for user visibility
        try {
            if (ticketNumber) await safeSend(thread)
        }
        catch (e) { }
    }
    catch (e) { }
    try {
        await safeReply(interaction, { content: 'Ticket aberto com sucesso!', ephemeral: true });
    }
    catch (e) { }
}
async function saveTranscriptAndDelete(interaction) {
    const thread = interaction.channel;
    if (!thread || (thread.type !== ChannelType.GuildPublicThread && thread.type !== ChannelType.PrivateThread)) {
        await safeReply(interaction, { content: 'Este botão deve ser usado dentro da thread do ticket.', ephemeral: true });
        return;
    }
    const messages = await safeFetchMessages(thread, { limit: 100 }) || await thread.messages.fetch({ limit: 100 });
    const sortedMessages = Array.from(messages.values())
        .map(m => m)
        .filter(m => m && typeof m.createdTimestamp === 'number')
        .sort((a, b) => a.createdTimestamp - b.createdTimestamp);
    const firstMsg = sortedMessages.length > 0 ? sortedMessages[0] : null;
    const openedAt = firstMsg ? new Date(firstMsg.createdTimestamp) : (thread.createdAt ? new Date(thread.createdAt) : new Date());
    const closedAt = new Date();
    const opener = firstMsg && firstMsg.author ? (firstMsg.author.tag || firstMsg.author.id || 'Desconhecido') : 'Desconhecido';
    const closer = interaction.user?.tag || interaction.user?.id || 'Desconhecido';
    let ticketNumber = null;
    try {
        if (mongoEnabled && mongoDb && mongoDb.ticketsNumbers) {
            const docNum = await mongoDb.ticketsNumbers.findOne({ _id: thread.id }).catch(() => null);
            ticketNumber = docNum && docNum.number ? docNum.number : null;
        }
    }
    catch (e) { ticketNumber = null; }
    // fallback: try Mongo, then qdb, then local QuickDB mapping for ticket number
    if (!ticketNumber) {
        try {
            if (mongoEnabled && mongoDb && mongoDb.ticketsNumbers) {
                const docNum = await mongoDb.ticketsNumbers.findOne({ _id: thread.id }).catch(() => null);
                ticketNumber = docNum && docNum.number ? docNum.number : null;
            }
        }
        catch (e) { }
    }
    if (!ticketNumber) {
        try {
            const n = await db.get(`tickets_number:${thread.id}`);
            if (n) ticketNumber = String(n);
        }
        catch (e) { }
    }
    if (!ticketNumber) {
        try {
            const n2 = await db.get(`ticket_number_${thread.id}`); // legacy key
            if (n2) ticketNumber = String(n2);
        }
        catch (e) { }
    }
    // debug: log DB keys/values for this thread
    /*try {
        const counterKey = `tickets_counter_${interaction.guildId}`;
        const ck = await db.get(counterKey).catch(() => null);
        const tn = await db.get(`tickets_number_${thread.id}`).catch(() => null);
        const tn2 = await db.get(`ticket_number_${thread.id}`).catch(() => null);
        console.log(`[tickets] closing thread=${thread.id} guild=${interaction.guildId} counter=${ck} tickets_number=${tn} ticket_number=${tn2} resolved=${ticketNumber}`);
    }
    catch (e) { }*/
    const participants = Array.from(new Set(sortedMessages.map((m) => m.author ? (m.author.tag || m.author.id) : 'Desconhecido')));
    const lines = sortedMessages.map((m) => `[${new Date(m.createdTimestamp).toLocaleString()}] ${m.author ? (m.author.tag || m.author.id) : 'Desconhecido'}: ${m.content}`);
    const transcript = lines.join('\n');
    // Embed com informações do ticket
    const infoEmbed = new EmbedBuilder()
         .setAuthor({ name: 'Ticket Fechado', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
        .setColor(0x5865F2)
        .addFields(
    // incluir número do ticket se houver
    ticketNumber ? { name: 'Número do ticket', value: `#${ticketNumber}`, inline: true } : { name: 'Número do ticket', value: 'N/A', inline: true }, { name: 'Nome do ticket', value: thread.name || 'Desconhecido', inline: true }, { name: 'ID do ticket', value: thread.id || 'Desconhecido', inline: true }, { name: 'Função', value: (thread.name || '').replace('ticket-', '') || 'Desconhecido', inline: true }, { name: 'Abertura', value: openedAt.toLocaleString(), inline: true }, { name: 'Fechamento', value: closedAt.toLocaleString(), inline: true }, { name: 'Quem abriu', value: opener, inline: true }, { name: 'Quem fechou', value: closer, inline: true }, { name: 'Participantes', value: participants.join(', ') || 'Nenhum', inline: false }, { name: 'Quantidade de mensagens', value: sortedMessages.length.toString(), inline: true });
    const keys = getGuildKeys(interaction.guildId);
    let logsChannelId = null;
    try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
            const g = await mongoDb.guilds.findOne({ id: interaction.guildId }).catch(() => null) || {};
            logsChannelId = g.ticketsLogsChannel || null;
        }
    }
    catch (e) { logsChannelId = null; }
    if (logsChannelId) {
        const logsChannel = interaction.guild.channels.cache.get(logsChannelId);
        if (logsChannel?.isTextBased()) {
            const filename = ticketNumber ? `transcript-${ticketNumber}-${thread.id}.txt` : `transcript-${thread.id}.txt`;
            await logsChannel.send({ embeds: [infoEmbed], files: [{ attachment: Buffer.from(transcript, 'utf-8'), name: filename }] });
        }
    }
    // MongoDB fallback: salvar log estruturado se disponível
    if (mongoEnabled && mongoDb.tickets) {
        try {
            const sorted = Array.from(messages.values())
                .sort((a, b) => a.createdTimestamp - b.createdTimestamp)
                .map((m) => ({
                authorTag: m.author?.tag || 'Sistema',
                authorId: m.author?.id || '0',
                content: m.content || '',
                timestamp: new Date(m.createdTimestamp),
            }));
            await mongoDb.tickets.createLog?.({
                guildId: interaction.guildId,
                threadId: thread.id,
                ticketNumber: ticketNumber ?? null,
                name: thread.name,
                functionName: thread.name.split('•')[0]?.replace('-', '').trim(),
                openerId: thread.name.split('•')[1]?.trim(),
                messages: sorted,
                createdAt: sorted[0]?.timestamp ?? new Date(),
                closedAt: new Date(),
            });
        }
        catch { }
    }
    try {
        if (!interaction.replied && !interaction.deferred) {
            await interaction.reply({ content: 'Transcript salvo. Fechando ticket...', ephemeral: true });
        }
        else {
            await interaction.followUp({ content: 'Transcript salvo. Fechando ticket...', ephemeral: true });
        }
    }
    catch (e) { }
    // Limpar cache de tickets abertos que referenciem esta thread
    try {
        for (const [k, v] of openTicketCache.entries()) {
            if (v === thread.id)
                openTicketCache.delete(k);
        }
    }
    catch (e) { }
    // try to delete the thread; if deletion fails, archive as fallback
    try {
        await thread.delete().catch(() => null);
    }
    catch (e) {
        try { await thread.setArchived(true).catch(() => null); } catch (_) { }
    }
    // remover chaves associadas
    try {
        if (mongoEnabled && mongoDb && mongoDb.ticketsOpeners) {
            await mongoDb.ticketsOpeners.deleteOne({ _id: thread.id }).catch(() => null);
        }
    }
    catch (e) { }
    try {
        if (!(mongoEnabled && mongoDb && mongoDb.ticketsOpeners)) {
            try { await db.delete(`tickets_opener_${thread.id}`); } catch (e) { }
        }
    }
    catch (e) { }
    try {
        if (mongoEnabled && mongoDb && mongoDb.ticketsNumbers) {
            await mongoDb.ticketsNumbers.deleteOne({ _id: thread.id }).catch(() => null);
        }
    }
    catch (e) { }
    try {
        if (!(mongoEnabled && mongoDb && mongoDb.ticketsNumbers)) {
            try { await db.delete(`tickets_number:${thread.id}`); } catch (e) { }
            try { await db.delete(`ticket_number_${thread.id}`); } catch (e) { }
        }
    }
    catch (e) { }
    // remove any remaining mapping keys
    try {
        await db.delete(`tickets_number:${thread.id}`).catch(() => null);
        await db.delete(`ticket_number_${thread.id}`).catch(() => null);
    }
    catch (e) { }
}
export default createEvent({
    name: 'tickets-interactions',
    event: 'interactionCreate',
    async run(interaction) {
        if (interaction.isStringSelectMenu() && interaction.customId === 'ticket_select') {
            const value = interaction.values[0];
            if (value === 'none')
                return safeReply(interaction, { content: 'Nenhuma função configurada.', ephemeral: true });
            return openThreadAndControls(interaction, value);
        }
        if (interaction.isButton()) {
            switch (interaction.customId) {
                case 'ticket_panel_mentions': {
                    // Modal para configurar até 5 cargos para menção
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const existing = Array.isArray(panel.mentionRoles) ? panel.mentionRoles : [];
                    const modal = new ModalBuilder().setCustomId('ticket_modal_mentions').setTitle('Configurar menções de cargos');
                    for (let i = 1; i <= 5; i++) {
                        const input = new TextInputBuilder()
                            .setCustomId(`mention_role_${i}`)
                            .setLabel(`ID do cargo ${i}`)
                            .setPlaceholder('Opcional')
                            .setStyle(TextInputStyle.Short)
                            .setRequired(false);
                        // Prefill com valor salvo, se houver
                        if (existing[i - 1])
                            input.setValue(existing[i - 1]);
                        modal.addComponents(new ActionRowBuilder().addComponents(input));
                    }
                    return interaction.showModal(modal);
                }
                case 'ticket_panel_roles': {
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const existing = Array.isArray(panel.staffRoles) ? panel.staffRoles : [];
                    const modal = new ModalBuilder().setCustomId('ticket_modal_roles').setTitle('Configurar cargos do painel');
                    // Permitir até 5 cargos de staff (admin/support/auxiliar...)
                    const fields = [];
                    for (let i = 1; i <= 5; i++) {
                        const f = new TextInputBuilder()
                            .setCustomId(`ticket_roles_${i}`)
                            .setLabel(`ID do cargo staff ${i} (opcional)`)
                            .setPlaceholder(i <= 2 ? (i === 1 ? 'ID do cargo admin (recomendado)' : 'ID do cargo suporte (recomendado)') : 'ID do cargo opcional')
                            .setStyle(TextInputStyle.Short)
                            .setRequired(false);
                        // Prefill com valor salvo, se houver
                        if (existing[i - 1])
                            f.setValue(existing[i - 1]);
                        fields.push(f);
                        modal.addComponents(new ActionRowBuilder().addComponents(f));
                    }
                    return interaction.showModal(modal);
                }
                case 'ticket_panel_roles_quick': {
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const existing = Array.isArray(panel.staffRoles) ? panel.staffRoles : [];
                    const modal = new ModalBuilder().setCustomId('ticket_modal_roles_quick').setTitle('Configurar 3 cargos (rápido)');
                    for (let i = 1; i <= 3; i++) {
                        const f = new TextInputBuilder()
                            .setCustomId(`ticket_quick_role_${i}`)
                            .setLabel(i === 1 ? 'ID cargo admin (recomendado)' : (i === 2 ? 'ID cargo suporte (recomendado)' : 'ID cargo opcional'))
                            .setPlaceholder('ID do cargo (opcional)')
                            .setStyle(TextInputStyle.Short)
                            .setRequired(false);
                        if (existing[i - 1])
                            f.setValue(existing[i - 1]);
                        modal.addComponents(new ActionRowBuilder().addComponents(f));
                    }
                    return interaction.showModal(modal);
                }
                case 'ticket_admin_notify': {
                    // Defer imediato para evitar "Esta interação falhou" enquanto consultamos DB
                    try {
                        await interaction.deferReply({ ephemeral: true });
                    }
                    catch (e) { }
                    const thread = interaction.channel;
                    if (!thread)
                        return safeReply(interaction, { content: 'Uso inválido deste botão.', ephemeral: true });
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const adminRoleId = panel.adminRoleId;
                    const supportRoleId = panel.supportRoleId;
                    const openerId = await getThreadOpener(thread) || null;
                    const isMemberStaff = isStaff(interaction.member ?? (interaction.guild && interaction.guild.members.cache.get(interaction.user.id)), panel);
                    // Staff pode notificar livremente
                    if (isMemberStaff) {
                        // Mention staff roles se configuradas
                        let mentionStr = '';
                        if (Array.isArray(panel.mentionRoles) && panel.mentionRoles.length) {
                            mentionStr = panel.mentionRoles.map((id) => `<@&${id}>`).join(' ');
                        }
                        else {
                            const roles = [];
                            if (adminRoleId)
                                roles.push(`<@&${adminRoleId}>`);
                            if (supportRoleId)
                                roles.push(`<@&${supportRoleId}>`);
                            mentionStr = roles.join(' ');
                        }
                        await safeSend(thread, { content: `${mentionStr} — ${interaction.user} solicitou atendimento aqui.` });
                        return safeReply(interaction, { content: 'Equipe notificada.', ephemeral: true });
                    }
                    // Se não é staff: permitir apenas se for quem abriu, com cooldown de 5 minutos
                    if (openerId && openerId !== interaction.user.id) {
                        return safeReply(interaction, { content: 'Apenas a equipe pode notificar neste ticket.', ephemeral: true });
                    }
                    const lastKey = `ticket_last_notify_${thread.id}_${interaction.user.id}`;
                    try {
                        const last = await db.get(lastKey);
                        const now = Date.now();
                        const cooldown = 5 * 60 * 1000; // 5 minutos
                        if (last && (now - last) < cooldown) {
                            const remain = Math.ceil((cooldown - (now - last)) / 1000);
                            return safeReply(interaction, { content: `Aguarde ${remain} segundos antes de notificar novamente.`, ephemeral: true });
                        }
                        // registrar e notificar staff
                        await db.set(lastKey, Date.now());
                        let mentionStr = '';
                        if (Array.isArray(panel.mentionRoles) && panel.mentionRoles.length) {
                            mentionStr = panel.mentionRoles.map((id) => `<@&${id}>`).join(' ');
                        }
                        else {
                            const roles = [];
                            if (adminRoleId)
                                roles.push(`<@&${adminRoleId}>`);
                            if (supportRoleId)
                                roles.push(`<@&${supportRoleId}>`);
                            mentionStr = roles.join(' ');
                        }
                        await safeSend(thread, { content: `${mentionStr} — <@${interaction.user.id}> pediu atendimento.` });
                        return safeReply(interaction, { content: 'Equipe notificada. Aguarde atendimento.', ephemeral: true });
                    }
                    catch (e) {
                        return safeReply(interaction, { content: 'Erro ao processar notificação.', ephemeral: true });
                    }
                }
                case 'ticket_admin_rename': {
                    // Do not defer before showing the modal — calling showModal after reply/defer causes InteractionAlreadyReplied
                    // Keep the interaction unreplied so showModal can be presented to the user.
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const member = interaction.member ?? (interaction.guild && interaction.guild.members.cache.get(interaction.user.id));
                    if (!isStaff(member, panel))
                        return safeReply(interaction, { content: 'Você não tem permissão para renomear. Apenas a equipe de suporte pode usar este botão.', ephemeral: true });
                    const modal = new ModalBuilder().setCustomId('ticket_modal_rename').setTitle('Renomear Ticket');
                    const nameInput = new TextInputBuilder()
                        .setCustomId('ticket_new_name')
                        .setLabel('Novo nome da thread')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);
                    modal.addComponents(new ActionRowBuilder().addComponents(nameInput));
                    return interaction.showModal(modal);
                }
                case 'ticket_admin_delete_save': {
                    try {
                        await interaction.deferReply({ ephemeral: true });
                    }
                    catch (e) { }
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const member = interaction.member ?? (interaction.guild && interaction.guild.members.cache.get(interaction.user.id));
                    if (!isStaff(member, panel))
                        return safeReply(interaction, { content: 'Você não tem permissão para fechar/ salvar este ticket. Apenas a equipe de suporte pode usar este botão.', ephemeral: true });
                    return saveTranscriptAndDelete(interaction);
                }
                // 'Sincronizar' button removed — handler intentionally omitted.
                /* ticket_panel_post handled by responder to avoid duplicate execution */
                case 'ticket_panel_config': {
                    // debug log removed
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const modal = new ModalBuilder()
                        .setCustomId('ticket_modal_config')
                        .setTitle('Editar Ticket');
                    // ---------------------- TÍTULO ---------------------- //
                    const title = new TextInputBuilder()
                        .setCustomId('ticket_cfg_title')
                        .setLabel('TÍTULO')
                        .setPlaceholder('Insira aqui um nome, como: Entrar em contato')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true)
                        .setMaxLength(50)
                        .setValue(panel.titulo || '');
                    let descricaoValue = typeof panel.descricao === 'string' ? panel.descricao : '';
                    if (descricaoValue.length < 5)
                        descricaoValue = 'Descrição aqui...';
                    // -------------------- DESCRIÇÃO --------------------- //
                    const desc = new TextInputBuilder()
                        .setCustomId('ticket_cfg_desc')
                        .setLabel('DESCRIÇÃO')
                        .setPlaceholder('Insira aqui uma descrição.')
                        .setStyle(TextInputStyle.Paragraph)
                        .setRequired(true)
                        .setMaxLength(400)
                        .setValue(panel.descricao || '');
                    // ---------------------- BANNER ---------------------- //
                    const banner = new TextInputBuilder()
                        .setCustomId('ticket_cfg_banner')
                        .setLabel('BANNER (OPCIONAL)')
                        .setPlaceholder('Insira aqui uma URL de uma imagem ou GIF')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false)
                        .setValue(typeof panel.banner === 'string' ? panel.banner : '');
                    // --------------------- COR DO EMBED --------------------- //
                    let corValue = "";
                    if (panel.cor) {
                        try {
                            corValue = panel.cor.toString(16);
                        }
                        catch { }
                    }
                    const color = new TextInputBuilder()
                        .setCustomId('ticket_cfg_color')
                        .setLabel('COR DO EMBED (OPCIONAL)')
                        .setPlaceholder('Ex: FF0000 (vermelho) ou #00FF00 (verde)')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false)
                        .setValue(corValue);
                    // ---------------------- CANAL DE LOGS ---------------------- //
                    const logsValue = await db.get(keys.logs);
                    const logs = new TextInputBuilder()
                        .setCustomId('ticket_cfg_logs')
                        .setLabel('CANAL DE LOGS (OPCIONAL)')
                        .setPlaceholder('ID do canal de logs')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false)
                        .setValue(typeof logsValue === "string" ? logsValue : "");
                    // --- ADICIONA TODAS AS LINHAS NO MODAL ---
                    modal.addComponents(new ActionRowBuilder().addComponents(title), new ActionRowBuilder().addComponents(desc), new ActionRowBuilder().addComponents(banner), new ActionRowBuilder().addComponents(color), new ActionRowBuilder().addComponents(logs));
                    return interaction.showModal(modal);
                }
                case 'ticket_panel_add': {
                    // debug log removed
                    // Limite máximo de 5 funções (apenas válidas)
                    const keys = getGuildKeys(interaction.guildId);
                    const list = await readFunctionsByGuild(interaction.guildId) || [];
                    const validList = list.filter(f => typeof f?.nome === 'string' && f.nome.trim().length > 0);
                    if (validList.length >= 5) {
                        return safeReply(interaction, { content: 'Limite máximo de 5 funções atingido.', ephemeral: true });
                    }
                    const modal = new ModalBuilder().setCustomId('ticket_modal_add').setTitle('Adicionar função');
                    const nome = new TextInputBuilder()
                        .setCustomId('ticket_add_label')
                        .setLabel('Nome da função')
                        .setPlaceholder('Insira aqui um nome, como: Suporte')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true);
                    const pre = new TextInputBuilder()
                        .setCustomId('ticket_add_pre')
                        .setLabel('Pré descrição')
                        .setPlaceholder('Insira aqui uma pré descrição, ex: "Preciso de suporte."')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(true)
                        .setMinLength(5)
                        .setMaxLength(100);
                    const desc = new TextInputBuilder()
                        .setCustomId('ticket_add_desc')
                        .setLabel('Descrição')
                        .setPlaceholder('Insira aqui a descrição da função.')
                        .setStyle(TextInputStyle.Paragraph)
                        .setRequired(false)
                        .setMaxLength(400);
                    const banner = new TextInputBuilder()
                        .setCustomId('ticket_add_banner')
                        .setLabel('Banner (opcional)')
                        .setPlaceholder('Insira aqui uma URL de uma imagem ou GIF')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false);
                    const emoji = new TextInputBuilder()
                        .setCustomId('ticket_add_emoji')
                        .setLabel('Emoji da função')
                        .setPlaceholder('Insira um ID de um emoji do servidor.')
                        .setStyle(TextInputStyle.Short)
                        .setRequired(false);
                    modal.addComponents(new ActionRowBuilder().addComponents(nome), new ActionRowBuilder().addComponents(pre), new ActionRowBuilder().addComponents(desc), new ActionRowBuilder().addComponents(banner), new ActionRowBuilder().addComponents(emoji));
                    return interaction.showModal(modal);
                }
                case 'ticket_panel_edit': {
                    // debug log removed
                    // Ephemeral select para escolher função a editar, conforme screenshots
                    const keys = getGuildKeys(interaction.guildId);
                    const list = await readFunctionsByGuild(interaction.guildId) || [];
                    const pick = new StringSelectMenuBuilder()
                        .setCustomId('ticket_panel_edit_pick')
                        .setPlaceholder('Selecione uma função para editar')
                        .setMinValues(1)
                        .setMaxValues(1);
                    const seen = new Set();
                    for (const f of list) {
                        const nome = typeof f?.nome === 'string' && f.nome.trim().length ? f.nome.trim() : null;
                        if (!nome)
                            continue;
                        const val = `fn:${nome}`;
                        if (seen.has(val))
                            continue;
                        seen.add(val);
                        const opt = new StringSelectMenuOptionBuilder().setLabel(nome).setValue(val);
                        const desc = typeof f?.pre === 'string' ? f.pre.slice(0, 100) : '';
                        if (desc.length > 0)
                            opt.setDescription(desc);
                        pick.addOptions(opt);
                        if (seen.size >= 25)
                            break;
                    }
                    if (seen.size === 0) {
                        pick.addOptions(new StringSelectMenuOptionBuilder().setLabel('Sem funções').setValue('none').setDescription('Nenhuma função configurada'));
                        pick.setDisabled(true);
                    }
                    const row = new ActionRowBuilder().addComponents(pick);
                    return safeReply(interaction, { content: 'Selecione uma função para editar.', components: [row], ephemeral: true });
                }
                case 'ticket_panel_remove': {
                    // debug log removed
                    // Ephemeral select para remover função
                    const keys = getGuildKeys(interaction.guildId);
                    const list = await readFunctionsByGuild(interaction.guildId) || [];
                    const pick = new StringSelectMenuBuilder()
                        .setCustomId('ticket_panel_remove_pick')
                        .setPlaceholder('Clique aqui para selecionar')
                        .setMinValues(1)
                        .setMaxValues(1);
                    const seen = new Set();
                    for (const f of list) {
                        const nome = typeof f?.nome === 'string' && f.nome.trim().length ? f.nome.trim() : null;
                        if (!nome)
                            continue;
                        const val = `fn:${nome}`;
                        if (seen.has(val))
                            continue;
                        seen.add(val);
                        const opt = new StringSelectMenuOptionBuilder().setLabel(nome).setValue(val);
                        const desc = typeof f?.pre === 'string' ? f.pre.slice(0, 100) : '';
                        if (desc.length > 0)
                            opt.setDescription(desc);
                        pick.addOptions(opt);
                        if (seen.size >= 25)
                            break;
                    }
                    if (seen.size === 0) {
                        pick.addOptions(new StringSelectMenuOptionBuilder().setLabel('Sem funções').setValue('none').setDescription('Nenhuma função configurada'));
                        pick.setDisabled(true);
                    }
                    const row = new ActionRowBuilder().addComponents(pick);
                    return safeReply(interaction, { content: 'Selecione uma função para remover.', components: [row], ephemeral: true });
                }
            }
        }
        if (interaction.isStringSelectMenu()) {
            // Seleções para editar/remover funções
            if (interaction.customId === 'ticket_panel_edit_pick') {
                const nome = interaction.values[0].slice(3);
                const keys = getGuildKeys(interaction.guildId);
                const list = await readFunctionsByGuild(interaction.guildId) || [];
                const item = list.find((f) => (typeof f?.nome === 'string' ? f.nome.toLowerCase() : '') === nome.toLowerCase());
                if (!item) {
                    return safeReply(interaction, { content: 'Função não encontrada para edição.', ephemeral: true });
                }
                const modal = new ModalBuilder().setCustomId(`ticket_modal_edit:${nome}`).setTitle('Editar Função');
                const label = new TextInputBuilder()
                    .setCustomId('ticket_edit_label')
                    .setLabel('Novo nome (opcional)')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false)
                    .setValue(typeof item.nome === 'string' ? item.nome.slice(0, 100) : '');
                const pre = new TextInputBuilder()
                    .setCustomId('ticket_edit_pre')
                    .setLabel('Nova pré descrição (opcional)')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false)
                    .setMinLength(5)
                    .setMaxLength(100)
                    .setValue(typeof item.pre === 'string' ? item.pre.slice(0, 100) : '');
                let descValue = typeof item.desc === 'string' ? item.desc.slice(0, 400) : '';
                if (descValue.length > 0 && descValue.length < 5)
                    descValue = descValue.padEnd(5, ' ');
                const desc = new TextInputBuilder()
                    .setCustomId('ticket_edit_desc')
                    .setLabel('Nova descrição (opcional)')
                    .setStyle(TextInputStyle.Paragraph)
                    .setRequired(false)
                    .setMaxLength(400)
                    .setValue(descValue);
                const banner = new TextInputBuilder()
                    .setCustomId('ticket_edit_banner')
                    .setLabel('URL do banner (opcional)')
                    .setPlaceholder('Insira aqui uma URL de uma imagem ou GIF')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false)
                    .setValue(typeof item.banner === 'string' ? item.banner.slice(0, 400) : '');
                const emoji = new TextInputBuilder()
                    .setCustomId('ticket_edit_emoji')
                    .setLabel('Emoji da função (opcional)')
                    .setPlaceholder('Insira um ID de emoji do servidor')
                    .setStyle(TextInputStyle.Short)
                    .setRequired(false)
                    .setValue(typeof item.emoji === 'string' ? item.emoji.slice(0, 100) : '');
                modal.addComponents(new ActionRowBuilder().addComponents(label), new ActionRowBuilder().addComponents(pre), new ActionRowBuilder().addComponents(desc), new ActionRowBuilder().addComponents(banner), new ActionRowBuilder().addComponents(emoji));
                return interaction.showModal(modal);
            }
            if (interaction.customId === 'ticket_panel_remove_pick') {
                const nome = interaction.values[0].slice(3);
                const keys = getGuildKeys(interaction.guildId);
                const list = await readFunctionsByGuild(interaction.guildId) || [];
                const next = list.filter((f) => (typeof f?.nome === 'string' ? f.nome.toLowerCase() : '') !== nome.toLowerCase());
                // debug log removed
                await writeFunctionsByGuild(interaction.guildId, next);
                await updatePublishedPanelIfExists(interaction.guildId, interaction);
                // Do not modify the admin message UI — only acknowledge the action.
                try {
                    return safeReply(interaction, { content: '✅ | Função removida com sucesso!', ephemeral: true });
                }
                catch (e) {
                    return safeReply(interaction, { content: '✅ | Função removida com sucesso!', ephemeral: true });
                }
                // note: we intentionally do not update the original admin message/embed/components here
            }
        }
        if (interaction.isModalSubmit()) {
            switch (interaction.customId) {
                case 'ticket_modal_mentions': {
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const roles = [];
                    for (let i = 1; i <= 5; i++) {
                        const val = interaction.fields.getTextInputValue(`mention_role_${i}`);
                        if (val && val.trim().length > 0)
                            roles.push(val.trim());
                    }
                    await writePanelByGuild(interaction.guildId, { ...panel, mentionRoles: roles });
                    await updatePublishedPanelIfExists(interaction.guildId, interaction);
                    return safeReply(interaction, { content: 'Menções de cargos configuradas!', ephemeral: true });
                }
                case 'ticket_modal_roles': {
                    const keys = getGuildKeys(interaction.guildId);
                    const roles = [];
                    for (let i = 1; i <= 5; i++) {
                        const val = interaction.fields.getTextInputValue(`ticket_roles_${i}`);
                        if (val && val.trim().length > 0)
                            roles.push(val.trim());
                    }
                    // Salva no painel: staffRoles (array) e mantém compatibilidade com adminRole/supportRole
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const next = { ...panel, staffRoles: roles };
                    if (roles[0])
                        next.adminRoleId = roles[0];
                    if (roles[1])
                        next.supportRoleId = roles[1];
                    await writePanelByGuild(interaction.guildId, next);
                    await updatePublishedPanelIfExists(interaction.guildId, interaction);
                    return safeReply(interaction, { content: 'Cargos de staff configurados com sucesso!', ephemeral: true });
                }
                case 'ticket_modal_roles_quick': {
                    const keys = getGuildKeys(interaction.guildId);
                    const roles = [];
                    for (let i = 1; i <= 3; i++) {
                        const val = interaction.fields.getTextInputValue(`ticket_quick_role_${i}`);
                        if (val && val.trim().length > 0)
                            roles.push(val.trim());
                    }
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const next = { ...panel, staffRoles: roles };
                    if (roles[0])
                        next.adminRoleId = roles[0];
                    if (roles[1])
                        next.supportRoleId = roles[1];
                    await writePanelByGuild(interaction.guildId, next);
                    await updatePublishedPanelIfExists(interaction.guildId, interaction);
                    return safeReply(interaction, { content: 'Cargos rápidos configurados com sucesso!', ephemeral: true });
                }
                // ticket_modal_hours removido — não processamos horários
                case 'ticket_modal_rename': {
                    const newName = interaction.fields.getTextInputValue('ticket_new_name');
                    const thread = interaction.channel;
                    if (thread && (thread.type === ChannelType.GuildPublicThread || thread.type === ChannelType.PrivateThread))
                        await thread.setName(newName);
                    return safeReply(interaction, { content: 'Thread renomeada.', ephemeral: true });
                }
                case 'ticket_modal_config': {
                    const keys = getGuildKeys(interaction.guildId);
                    const panel = await readPanelByGuild(interaction.guildId) || {};
                    const titulo = interaction.fields.getTextInputValue('ticket_cfg_title');
                    const descricao = interaction.fields.getTextInputValue('ticket_cfg_desc');
                    let banner = interaction.fields.getTextInputValue('ticket_cfg_banner');
                    let colorStr = interaction.fields.getTextInputValue('ticket_cfg_color');
                    let logsId = interaction.fields.getTextInputValue('ticket_cfg_logs');
                    // Valores padrão para opcionais
                    if (!banner || !banner.startsWith('http'))
                        banner = 'https://i.imgur.com/0T6VqGe.png';
                    if (!colorStr)
                        colorStr = '5865F2';
                    if (!logsId)
                        logsId = '';
                    const corHex = colorStr ? colorStr.replace('#', '').trim() : '';
                    const cor = corHex ? parseInt(corHex, 16) : panel.cor;
                    const next = {
                        ...panel,
                        titulo,
                        descricao,
                        banner,
                        cor: typeof cor === 'number' ? cor : panel.cor,
                    };
                    if (logsId)
                        await setAndCache(keys.logs, logsId);
                    await writePanelByGuild(interaction.guildId, next);
                    await updatePublishedPanelIfExists(interaction.guildId, interaction);
                    return safeReply(interaction, { content: 'Embed definida.', ephemeral: true });
                }
                case 'ticket_modal_add': {
                    const keys = getGuildKeys(interaction.guildId);
                    const list = await readFunctionsByGuild(interaction.guildId) || [];
                    const nomeNovo = interaction.fields.getTextInputValue('ticket_add_label').trim();
                    if (list.some(f => typeof f?.nome === 'string' && f.nome.trim().toLowerCase() === nomeNovo.toLowerCase())) {
                        return safeReply(interaction, { content: 'Já existe uma função com esse nome!', ephemeral: true });
                    }
                    // Normalize and validate emoji input
                    const rawEmoji = interaction.fields.getTextInputValue('ticket_add_emoji') || '';
                    let savedEmoji = '';
                    if (rawEmoji && rawEmoji.trim().length) {
                        const norm = await normalizeEmojiInput(rawEmoji, interaction);
                        if (!norm)
                            return safeReply(interaction, { content: 'Emoji inválido. Use um emoji Unicode, menção custom (<:name:id>) ou o ID.', ephemeral: true });
                        savedEmoji = norm;
                    }
                    // debug log removed
                    list.push({
                        nome: nomeNovo,
                        pre: interaction.fields.getTextInputValue('ticket_add_pre') || '',
                        desc: interaction.fields.getTextInputValue('ticket_add_desc') || '',
                        banner: interaction.fields.getTextInputValue('ticket_add_banner') || '',
                        emoji: savedEmoji,
                    });
                    await writeFunctionsByGuild(interaction.guildId, list);
                    await updatePublishedPanelIfExists(interaction.guildId, interaction);
                    // Do not update the admin message UI; only acknowledge.
                    return safeReply(interaction, { content: 'Função adicionada.', ephemeral: true });
                }
                default: {
                    // ticket_modal_edit:<nome>
                    if (interaction.customId.startsWith('ticket_modal_edit:')) {
                        const nomeSel = interaction.customId.slice('ticket_modal_edit:'.length);
                        const keys = getGuildKeys(interaction.guildId);
                        const list = await readFunctionsByGuild(interaction.guildId) || [];
                        const item = list.find((f) => (typeof f?.nome === 'string' ? f.nome.toLowerCase() : '') === nomeSel.toLowerCase());
                        if (!item)
                            return safeReply(interaction, { content: 'Função não encontrada.', ephemeral: true });
                        const novoNome = interaction.fields.getTextInputValue('ticket_edit_label');
                        const novoPre = interaction.fields.getTextInputValue('ticket_edit_pre');
                        const novaDesc = interaction.fields.getTextInputValue('ticket_edit_desc');
                        const novoBanner = interaction.fields.getTextInputValue('ticket_edit_banner');
                        const novoEmoji = interaction.fields.getTextInputValue('ticket_edit_emoji');
                        if (novoNome && novoNome.trim().length)
                            item.nome = novoNome.trim();
                        if (novoPre && novoPre.trim().length)
                            item.pre = novoPre.trim();
                        if (novaDesc && novaDesc.trim().length)
                            item.desc = novaDesc.trim();
                        if (novoBanner && novoBanner.trim().length)
                            item.banner = novoBanner.trim();
                        if (novoEmoji && novoEmoji.trim().length) {
                            const norm = await normalizeEmojiInput(novoEmoji, interaction);
                            if (!norm)
                                return safeReply(interaction, { content: 'Emoji inválido. Use um emoji Unicode, menção custom (<:name:id>) ou o ID.', ephemeral: true });
                            item.emoji = norm;
                        }
                        // debug log removed
                        await writeFunctionsByGuild(interaction.guildId, list);
                        await updatePublishedPanelIfExists(interaction.guildId, interaction);
                        // Do not update the admin message UI — only acknowledge the edit.
                        return safeReply(interaction, { content: '✅ | Função editada com sucesso!', ephemeral: true });
                    }
                }
            }
        }
    },
});
