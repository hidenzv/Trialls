import { PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, ApplicationCommandType } from 'discord.js';
import { createCommand } from '#base';
import { db as mongoDb, mongoEnabled } from '#database';
export default createCommand({
    name: 'tickets',
    description: 'Gerenciar e postar o painel de tickets (unificado)',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.Administrator],
    async run(interaction) {
        if (!interaction.inGuild()) {
            await interaction.reply({ content: 'Use em um servidor.', ephemeral: true });
            return;
        }
        const guildId = interaction.guildId;
        let panel = {};
        let funcs = [];
        try {
            if (mongoEnabled && mongoDb && mongoDb.guilds) {
                const g = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null) || {};
                panel = g.ticketsPanel || {};
                funcs = Array.isArray(g.ticketsFunctions) ? g.ticketsFunctions : [];
            }
        }
        catch (e) { panel = {}; funcs = []; }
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
                    // let discord handle named colors
                    return fallback;
                }
            }
            catch (e) { }
            return fallback;
        }
        const embed = new EmbedBuilder()
            .setTitle(panel?.titulo ?? 'Central de Atendimento | Tickets')
            .setDescription(panel?.descricao ?? 'Selecione uma opção para abrir atendimento.')
            .setColor(resolveColor(panel?.cor));
        if (panel?.banner)
            embed.setImage(panel.banner);
        // Menu de opções do usuário (se houver funções)
        const menu = new StringSelectMenuBuilder()
            .setCustomId('ticket_select')
            .setPlaceholder('Clique aqui para ver as opções')
            .addOptions((() => {
            const source = (funcs.length ? funcs : [{ nome: 'Sem opções', pre: 'Adicione funções no painel', desc: '', banner: null }]);
            const seen = new Set();
            const options = [];
            for (const raw of source) {
                if (options.length >= 25)
                    break;
                const nome = typeof raw?.nome === 'string' && raw.nome.trim().length ? raw.nome.trim() : 'Opção';
                const pre = typeof raw?.pre === 'string' ? raw.pre : '';
                const val = nome === 'Sem opções' ? 'ticket:none' : `ticket:${nome}`;
                if (seen.has(val))
                    continue; // evitar valores duplicados
                seen.add(val);
                const opt = new StringSelectMenuOptionBuilder().setLabel(nome).setValue(val);
                const desc = pre.slice(0, 100);
                if (desc.length > 0)
                    opt.setDescription(desc);
                options.push(opt);
            }
            return options;
        })())
            .setDisabled(funcs.length === 0);
        const rowUser = new ActionRowBuilder().addComponents(menu);
        // Controles administrativos (restaurados + configurar cargos)
        const adminRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_panel_config').setLabel('Definir aparência do painel').setStyle(ButtonStyle.Primary), new ButtonBuilder().setCustomId('ticket_panel_roles').setLabel('Configurar cargos').setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId('ticket_panel_add').setLabel('Adicionar função').setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId('ticket_panel_edit').setLabel('Editar funções').setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId('ticket_panel_remove').setLabel('Remover função').setStyle(ButtonStyle.Danger));
        const adminRow2 = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_admin_sync').setLabel('Sincronizar').setStyle(ButtonStyle.Secondary));
        const postRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_panel_post').setLabel('Postar mensagem').setStyle(ButtonStyle.Primary));
        await interaction.reply({ embeds: [embed], components: [rowUser, adminRow, adminRow2, postRow], ephemeral: true });
        return;
    }
});
