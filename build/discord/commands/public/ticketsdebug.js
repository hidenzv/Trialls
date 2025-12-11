import { ApplicationCommandType, PermissionFlagsBits } from 'discord.js';
import { createCommand } from '#base';
import { db as mongoDb, mongoEnabled } from '#database';
export default createCommand({
    name: 'ticketsdebug',
    description: 'Mostra os dados do painel de tickets desta guild',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.ManageGuild],
    async run(interaction) {
        if (!interaction.inGuild()) {
            await interaction.reply({ content: 'Use em um servidor.', ephemeral: true });
            return;
        }
        const guildId = interaction.guildId;
        let panel = null;
        let funcs = [];
        try {
            if (mongoEnabled && mongoDb && mongoDb.guilds) {
                const g = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null) || {};
                panel = g.ticketsPanel || null;
                funcs = Array.isArray(g.ticketsFunctions) ? g.ticketsFunctions : [];
            }
        }
        catch (e) { panel = null; funcs = []; }
        const payload = {
            guildId,
            panel: panel ?? null,
            functionsCount: Array.isArray(funcs) ? funcs.length : 0,
            functions: Array.isArray(funcs) ? funcs.slice(0, 10) : [],
        };
        const content = 'Debug de tickets (parcial):\n```json\n' + JSON.stringify(payload, null, 2) + '\n```';
        await interaction.reply({ content, ephemeral: true });
    }
});
