import { createCommand } from "#base";
import { sendCommandLog } from "#functions";
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ApplicationCommandType, EmbedBuilder, PermissionsBitField } from "discord.js";
createCommand({
    name: "removercargo",
    description: "Remover um cargo de um usuário",
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: "usuario", description: "Usuário a remover o cargo", type: 6, required: true },
        { name: "cargo", description: "Cargo a ser removido", type: 8, required: true }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        const member = interaction.options.getMember("usuario");
        const role = interaction.options.getRole("cargo");
        if (!guild) {
            await interaction.reply({ content: "Comando disponível somente em servidores.", ephemeral: true });
            return;
        }
        // Não bloquear por ausência de canal específico; usar slot unificado 'comandos' se existir
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        if (!memberPerms || !memberPerms.has(PermissionsBitField.Flags.ManageRoles)) {
            await interaction.reply({ content: "Você precisa da permissão `Gerenciar Cargos`.", ephemeral: true });
            return;
        }
        if (!member) {
            await interaction.reply({ content: `Para utilizar o comando, use /removercargo usuario: (mencione) cargo: (mencione)`, ephemeral: true });
            return;
        }
        if (!role) {
            await interaction.reply({ content: `Para utilizar o comando, use /removercargo usuario: (mencione) cargo: (mencione)`, ephemeral: true });
            return;
        }
        if (!role.editable) {
            const e = new EmbedBuilder()
                .setAuthor({ name: 'Sistema de Cargos', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setDescription(`Este cargo está acima de mim.`)
                .setColor("Red")
                .setTimestamp()
                .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined });
            await interaction.reply({ embeds: [e], ephemeral: true });
            return;
        }
        // evitar remover se o usuário não possui o cargo
        if (!member.roles.cache.has(role.id)) {
            await interaction.reply({ content: 'O usuário não possui este cargo.', ephemeral: true });
            return;
        }
        // Prepare embed for public feedback
        const success = new EmbedBuilder()
            .setAuthor({ name: `Sistema de Cargos`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp` })
            .setColor("Red")
            .addFields({ name: `👤 Staff`, value: `> ${author} \`${author.tag}\``, inline: true }, { name: `👤 Usuário`, value: `> ${member} \`${member.user.tag}\``, inline: true }, { name: `⠀`, value: `⠀`, inline: true }, { name: `📁 Cargo Removido`, value: `> ${role}`, inline: true })
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined })
            .setTimestamp();
        const replyMsg = await safeInteractionReply(interaction, { embeds: [success], fetchReply: true });
        if (replyMsg)
            setTimeout(() => replyMsg.delete().catch(() => { }), 10000);
        else
            await safeInteractionReply(interaction, { content: 'Erro ao enviar confirmação.', ephemeral: true });
        // log unificado
        await sendCommandLog(guild, { embeds: [
                new EmbedBuilder()
                    .setAuthor({ name: `Sistema de Cargos`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp` })
                    .setColor("Red")
                    .addFields({ name: `👤 Staff`, value: `> ${author} \`${author.tag}\``, inline: true }, { name: `👤 Usuário`, value: `> ${member} \`${member.user.tag}\``, inline: true }, { name: `⠀`, value: `⠀`, inline: true }, { name: `📁 Cargo Removido`, value: `> ${role}`, inline: true })
                    .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined })
                    .setTimestamp()
            ] });
        await member.roles.remove(role).catch(async (err) => {
            await safeInteractionReply(interaction, { content: `Erro ao remover o cargo: ${String(err)}`, ephemeral: true });
        });
        return;
    }
});
