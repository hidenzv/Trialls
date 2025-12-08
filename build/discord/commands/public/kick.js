import { createCommand } from "#base";
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { sendCommandLog } from "#functions";
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, PermissionsBitField } from "discord.js";
createCommand({
    name: 'kick',
    description: 'Expulsar um usuário do servidor',
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: 'usuario', description: 'Usuário a ser expulso', type: 6, required: true },
        { name: 'motivo', description: 'Motivo da expulsão', type: 3, required: false }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        const member = interaction.options.getMember('usuario');
        const motivo = interaction.options.getString('motivo') ?? 'Sem motivo';
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível somente em servidores.', ephemeral: true });
            return;
        }
        // segue sem depender de um canal específico, usaremos o slot unificado 'comandos' se existir
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        if (!memberPerms || !memberPerms.has(PermissionsBitField.Flags.KickMembers)) {
            await interaction.reply({ content: 'Você precisa da permissão `Expulsar Membros`.', ephemeral: true });
            return;
        }
        if (!member) {
            await interaction.reply({ content: 'Não foi possível encontrar o membro informado.', ephemeral: true });
            return;
        }
        if (member.roles.highest.position >= interaction.member.roles.highest.position) {
            await interaction.reply({ content: 'O usuário informado tem cargo superior ou equivalente ao seu.', ephemeral: true });
            return;
        }
        if (!member.kickable) {
            await interaction.reply({ content: 'Não foi possível expulsar este usuário.', ephemeral: true });
            return;
        }
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('confirm_kick').setLabel('Expulsar').setStyle(ButtonStyle.Danger), new ButtonBuilder().setCustomId('cancel_kick').setLabel('Cancelar').setStyle(ButtonStyle.Secondary));
        const confirmEmbed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de Banimentos', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setDescription(`Você deseja realmente expulsar este usuário: ${member}? Clique em **Expulsar** para confirmar.`)
            .setColor('Green')
            .setTimestamp()
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined });
        const msg = await safeInteractionReply(interaction, { embeds: [confirmEmbed], components: [row], fetchReply: true });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar confirmação de expulsão.', ephemeral: true });
            return;
        }
        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60_000, max: 1 });
        collector.on('collect', async (btn) => {
            if (btn.user.id !== author.id) {
                await btn.reply({ content: 'Apenas o autor do comando pode confirmar esta ação.', ephemeral: true });
                return;
            }
            await btn.deferUpdate();
            if (btn.customId === 'confirm_kick') {
                // kick
                await member.kick(motivo).catch(() => { });
                const success = new EmbedBuilder()
                    .setColor('Green')
                    .setAuthor({ name: 'Sistema de Banimentos', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                    .addFields({ name: '👤 Usuário', value: `> ${member} \`${member.user.tag}\``, inline: true }, { name: '👤 Staff', value: `> ${author} \`${author.tag}\``, inline: true }, { name: '🧾 Motivo', value: `> ${motivo}`, inline: true })
                    .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined })
                    .setTimestamp();
                await msg.edit({ embeds: [success], components: [] }).catch(() => { });
                // log unificado
                await sendCommandLog(guild, { embeds: [
                        new EmbedBuilder()
                            .setColor('Green')
                            .setAuthor({ name: 'Sistema de Banimentos', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                            .addFields({ name: '👤 Usuário', value: `> ${member} \`${member.user.tag}\``, inline: true }, { name: '👤 Staff', value: `> ${author} \`${author.tag}\``, inline: true }, { name: '🧾 Motivo', value: `> ${motivo}`, inline: true })
                            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined })
                            .setTimestamp()
                    ] });
                return;
            }
            if (btn.customId === 'cancel_kick') {
                await msg.delete().catch(() => { });
                return;
            }
        });
        collector.on('end', async () => {
            try {
                row.components.forEach((c) => c.setDisabled(true));
                await msg.edit({ components: [row] }).catch(() => { });
            }
            catch { }
        });
        return;
    }
});
