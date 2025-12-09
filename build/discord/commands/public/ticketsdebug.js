import { ApplicationCommandType, PermissionFlagsBits } from 'discord.js';
import { createCommand } from '#base';
import { getQuickDB } from '#database/quickAdapter.js';
const qdb = getQuickDB();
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
        const panel = await qdb.get(`tickets_panel_${guildId}`);
        const funcs = await qdb.get(`tickets_functions_${guildId}`);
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
