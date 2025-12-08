import { createCommand } from '#base';
import { sendCommandLog } from '#functions';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, PermissionsBitField } from 'discord.js';
createCommand({
    name: 'unban',
    description: 'Remover ban de um usuário pelo ID ou usuário',
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: 'usuario', description: 'Usuário (se estiver no cache)', type: 6, required: false },
        { name: 'id', description: 'ID do usuário a desbanir', type: 3, required: false }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        if (!memberPerms || !memberPerms.has(PermissionsBitField.Flags.BanMembers)) {
            await interaction.reply({ content: 'Você precisa da permissão `Banir Membros`.', ephemeral: true });
            return;
        }
        const usuario = interaction.options.getUser('usuario');
        const id = interaction.options.getString('id') ?? usuario?.id;
        if (!id) {
            await interaction.reply({ content: 'Você deve informar um usuário ou ID para desbanir.', ephemeral: true });
            return;
        }
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('confirm_unban').setLabel('Unban').setStyle(ButtonStyle.Danger), new ButtonBuilder().setCustomId('cancel_unban').setLabel('Cancelar').setStyle(ButtonStyle.Secondary));
        const confirmEmbed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de Banimentos', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setDescription(`Deseja realmente desbanir o usuário de ID ${id}?`)
            .setColor('Green')
            .setTimestamp();
        const msg = await safeInteractionReply(interaction, { embeds: [confirmEmbed], components: [row], fetchReply: true });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar confirmação de unban.', ephemeral: true });
            return;
        }
        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60000, max: 1 });
        collector.on('collect', async (btn) => {
            if (btn.user.id !== author.id) {
                await btn.reply({ content: 'Apenas o autor do comando pode confirmar.', ephemeral: true });
                return;
            }
            await btn.deferUpdate();
            if (btn.customId === 'confirm_unban') {
                await guild.members.unban(id).catch(async (err) => {
                    await safeInteractionReply(interaction, { content: `Erro ao desbanir: ${String(err)}`, ephemeral: true });
                });
                const success = new EmbedBuilder()
                    .setAuthor({ name: 'Sistema de Banimentos', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                    .setDescription(`Usuário <@${id}> desbanido.`)
                    .setColor('Green')
                    .setTimestamp()
                    .setTimestamp()
                    .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined });
                await msg.edit({ embeds: [success], components: [] }).catch(() => { });
                await sendCommandLog(guild, { embeds: [success] });
            }
            if (btn.customId === 'cancel_unban') {
                await msg.delete().catch(() => { });
            }
        });
        return;
    }
});
