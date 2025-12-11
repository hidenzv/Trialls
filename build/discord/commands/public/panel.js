import { PermissionFlagsBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder, ApplicationCommandType } from 'discord.js';
import { createCommand } from '#base';
import { db as mongoDb, mongoEnabled } from '#database';
export default createCommand({
    name: 'panel',
    description: 'Configurar e postar o painel de tickets',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.ManageGuild],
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
        const embed = new EmbedBuilder()
            .setTitle(panel?.titulo ?? 'Central de Atendimento | Tickets')
            .setDescription(panel?.descricao ?? 'Selecione uma opção para abrir atendimento.')
            .setColor(panel?.cor ?? '#5865F2');
        if (panel?.banner)
            embed.setImage(panel.banner);
        // Menu de opções do usuário (se houver funções)
        const menu = new StringSelectMenuBuilder()
            .setCustomId('ticket_select')
            .setPlaceholder('Clique aqui para ver as opções')
            .addOptions((funcs.length ? funcs : [{ nome: 'Sem opções', pre: 'Adicione funções no painel', desc: '', banner: null }])
            .slice(0, 25)
            .map((f) => ({ label: f.nome, description: (f.pre || '').slice(0, 100), value: f.nome === 'Sem opções' ? 'ticket:none' : `ticket:${f.nome}` })))
            .setDisabled(funcs.length === 0);
        const rowUser = new ActionRowBuilder().addComponents(menu);
        // Controles administrativos
        const adminRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_panel_config').setLabel('Definir aparência do painel').setStyle(ButtonStyle.Primary), new ButtonBuilder().setCustomId('ticket_panel_add').setLabel('Adicionar função').setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId('ticket_panel_edit').setLabel('Editar funções').setStyle(ButtonStyle.Secondary), new ButtonBuilder().setCustomId('ticket_panel_remove').setLabel('Remover função').setStyle(ButtonStyle.Danger), new ButtonBuilder().setCustomId('ticket_admin_sync').setLabel('Sincronizar').setStyle(ButtonStyle.Secondary));
        const postRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('ticket_panel_post').setLabel('Postar mensagem').setStyle(ButtonStyle.Primary));
        // Admin panel (ephemeral) mantém botões administrativos, mas a mensagem pública não
        await interaction.reply({ embeds: [embed], components: [rowUser, adminRow, postRow], ephemeral: true });
        return;
    }
});
