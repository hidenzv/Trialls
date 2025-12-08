import { createCommand } from "#base";
import { ApplicationCommandType, EmbedBuilder, PermissionsBitField } from "discord.js";
import { sendCommandLog } from "#functions";
import { safeInteractionReply } from '../../utils/discordSafe.js';
createCommand({
    name: "addcargo",
    description: "Atribuir um cargo a um usuário",
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: "usuario", description: "Usuário a receber o cargo", type: 6, required: true },
        { name: "cargo", description: "Cargo a ser atribuído", type: 8, required: true }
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
        // não bloquear quando não há canal específico; usar slot unificado 'comandos' se existir
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        if (!memberPerms || !memberPerms.has(PermissionsBitField.Flags.ManageRoles)) {
            await interaction.reply({ content: "Você precisa da permissão `Gerenciar Cargos`.", ephemeral: true });
            return;
        }
        if (!member) {
            await interaction.reply({ content: `Para utilizar o comando, use /addcargo usuário: (mencione) cargo: (mencione)`, ephemeral: true });
            return;
        }
        if (!role) {
            await interaction.reply({ content: `Para utilizar o comando, use /addcargo usuário: (mencione) cargo: (mencione)`, ephemeral: true });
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
        // evitar adicionar se o usuário já possui o cargo
        if (member.roles.cache.has(role.id)) {
            await interaction.reply({ content: 'O usuário já possui este cargo.', ephemeral: true });
            return;
        }
        // Prepare embed for public feedback
        const success = new EmbedBuilder()
            .setAuthor({ name: `Sistema de Cargos`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp` })
            .setColor("Green")
            .addFields({ name: `👤 Staff`, value: `> ${author} \`${author.tag}\``, inline: true }, { name: `👤 Usuário`, value: `> ${member} \`${member.user.tag}\``, inline: true }, { name: `⠀`, value: `⠀`, inline: true }, { name: `⚙️ Cargo Atribuído`, value: `> ${role}`, inline: true })
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined })
            .setTimestamp();
        // checar permissão do bot antes de tentar alterar cargos
        const botMember = guild.members.me;
        if (!botMember || !botMember.permissions.has(PermissionsBitField.Flags.ManageRoles)) {
            await safeInteractionReply(interaction, { content: "Não tenho permissão para gerenciar cargos neste servidor.", ephemeral: true });
            return;
        }
        const replyMsg = await safeInteractionReply(interaction, { embeds: [success], fetchReply: true });
        // delete feedback after 10s to mimic previous behavior (proteção caso não exista)
        if (replyMsg && typeof replyMsg.delete === "function") {
            setTimeout(() => replyMsg.delete().catch(() => { }), 10000);
        }
        // log unificado
        await sendCommandLog(guild, { embeds: [
                new EmbedBuilder()
                    .setAuthor({ name: `Sistema de Cargos`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp` })
                    .setColor("Green")
                    .addFields({ name: `👤 Staff`, value: `> ${author} \`${author.tag}\``, inline: true }, { name: `👤 Usuário`, value: `> ${member} \`${member.user.tag}\``, inline: true }, { name: `⠀`, value: `⠀`, inline: true }, { name: `⚙️ Cargo Atribuído`, value: `> ${role}`, inline: true })
                    .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined })
                    .setTimestamp()
            ] });
        // actually add the role
        await member.roles.add(role).catch(async (err) => {
            await safeInteractionReply(interaction, { content: `Erro ao atribuir o cargo: ${String(err)}`, ephemeral: true });
        });
        return;
    }
});
