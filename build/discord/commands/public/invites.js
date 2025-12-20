import { createCommand } from '#base';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ActionRowBuilder, ApplicationCommandType, EmbedBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';

createCommand({
    name: 'invites',
    description: 'Mostra todos os convites do servidor com paginação e ranking na primeira página.',
    type: ApplicationCommandType.ChatInput,
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild) {
            await safeInteractionReply(interaction, { content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        if (!interaction.memberPermissions?.has('Administrator')) {
            await safeInteractionReply(interaction, { content: 'Você precisa de permissão Administrador para usar este comando.', ephemeral: true });
            return;
        }

        const invites = await guild.invites.fetch().catch(() => null);
        if (!invites || invites.size === 0) {
            await safeInteractionReply(interaction, { content: '❌ Não encontrei convites neste servidor.', ephemeral: true });
            return;
        }

        const convitesArray = invites.map(inv => ({
            code: inv.code,
            inviterTag: inv.inviter ? inv.inviter.tag : 'Desconhecido',
            inviterId: inv.inviter ? inv.inviter.id : 'Desconhecido',
            uses: inv.uses,
            maxUses: inv.maxUses === 0 ? '∞' : inv.maxUses,
            expires: inv.maxAge === 0
                ? 'Nunca'
                : `<t:${Math.floor((inv.createdTimestamp / 1000) + inv.maxAge)}:R>`,
            created: `<t:${Math.floor(inv.createdTimestamp / 1000)}:R>`
        }));

        const ranking = {};
        convitesArray.forEach(inv => {
            if (!ranking[inv.inviterTag]) ranking[inv.inviterTag] = 0;
            ranking[inv.inviterTag] += inv.uses;
        });

        const medals = ['🥇', '🥈', '🥉'];
        const topRanking = Object.entries(ranking)
            .sort((a, b) => b[1] - a[1])
            .slice(0, 3)
            .map((r, i) => `${medals[i]} ${r[0]} - **${r[1]}** convites`)
            .join('\n') || 'Ninguém ainda.';

        let page = 0;
        const itemsPerPage = 5;
        const totalPages = Math.max(1, Math.ceil(convitesArray.length / itemsPerPage));

        const generateEmbed = (pageIndex) => {
            const start = pageIndex * itemsPerPage;
            const currentInvites = convitesArray.slice(start, start + itemsPerPage);
            const embed = new EmbedBuilder()
                .setTitle('📨 Sistema de convites')
                .setColor('#00BFFF')
                .setFooter({ text: `Página ${pageIndex + 1}/${totalPages}` });

            if (pageIndex === 0) {
                embed.addFields({ name: '🏆 Top convites', value: topRanking });
            }

            currentInvites.forEach(inv => {
                embed.addFields({
                    name: `Convite: ${inv.code}`,
                    value: `👑 **Criador:** ${inv.inviterTag} (${inv.inviterId ? `<@${inv.inviterId}>` : 'Desconhecido'})\n` +
                        `🔄 **Usos:** ${inv.uses} / ${inv.maxUses}\n` +
                        `⏳ **Expira:** ${inv.expires}\n` +
                        `📅 **Criado:** ${inv.created}`,
                    inline: false
                });
            });

            return embed;
        };

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder()
                .setCustomId('invites-prev')
                .setLabel('⬅️ Anterior')
                .setStyle(ButtonStyle.Primary)
                .setDisabled(true),
            new ButtonBuilder()
                .setCustomId('invites-next')
                .setLabel('➡️ Próximo')
                .setStyle(ButtonStyle.Primary)
                .setDisabled(totalPages <= 1)
        );

        const reply = await safeInteractionReply(interaction, { embeds: [generateEmbed(page)], components: [row], fetchReply: true, ephemeral: true });
        if (!reply) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar informações.', ephemeral: true });
            return;
        }

        const client = interaction.client;
        const handler = async (i) => {
            try {
                if (typeof i.isButton !== 'function' || !i.isButton()) return;
                if (i.customId !== 'invites-prev' && i.customId !== 'invites-next') return;
                if (i.user.id !== interaction.user.id) return i.reply({ content: 'Apenas o autor pode usar isso.', ephemeral: true });
                if (reply.id && i.message && i.message.id && i.message.id !== reply.id) return;

                if (i.customId === 'invites-prev') page = Math.max(0, page - 1);
                if (i.customId === 'invites-next') page = Math.min(totalPages - 1, page + 1);

                row.components[0].setDisabled(page === 0);
                row.components[1].setDisabled(page === totalPages - 1);

                await i.update({ embeds: [generateEmbed(page)], components: [row] }).catch(() => { });
            }
            catch (err) { }
        };

        client.on('interactionCreate', handler);
        setTimeout(() => client.off('interactionCreate', handler), 120000);
    }
});
