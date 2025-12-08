import { createCommand } from "#base";
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { sendCommandLog } from "#functions";
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, PermissionsBitField } from "discord.js";
import { db } from "../../../database/index.js";
createCommand({
    name: "ban",
    description: "Banir um usuário do servidor",
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: "usuario", description: "Usuário a ser banido", type: 6, required: true },
        { name: "motivo", description: "Motivo do banimento", type: 3, required: false }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        const member = interaction.options.getMember("usuario");
        const motivo = interaction.options.getString("motivo") || "Sem motivo";
        if (!guild) {
            await interaction.reply({ content: "Comando disponível apenas em servidores.", ephemeral: true });
            return;
        }
        const perms = interaction.memberPermissions ?? interaction.member?.permissions;
        if (!perms || !perms.has(PermissionsBitField.Flags.BanMembers)) {
            await interaction.reply({ content: "Você precisa da permissão `BAN_MEMBERS`.", ephemeral: true });
            return;
        }
        if (!member) {
            await interaction.reply({ content: "Usuário inválido.", ephemeral: true });
            return;
        }
        if (member.roles.highest.position >= interaction.member.roles.highest.position) {
            await interaction.reply({ content: "O usuário tem cargo superior ou equivalente.", ephemeral: true });
            return;
        }
        if (!member.bannable) {
            await interaction.reply({ content: "Não foi possível banir este usuário.", ephemeral: true });
            return;
        }
        // segue mesmo sem canal específico; usaremos o slot unificado 'comandos' se existir
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("confirm_ban").setStyle(ButtonStyle.Danger).setLabel("Banir"), new ButtonBuilder().setCustomId("cancel_ban").setStyle(ButtonStyle.Secondary).setLabel("Cancelar"));
        const confirmEmbed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de Banimentos', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setDescription(`Você deseja realmente banir este usuário: ${member}?`)
            .setColor("Green")
            .setTimestamp()
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined });
        const msg = await safeInteractionReply(interaction, { embeds: [confirmEmbed], components: [row], fetchReply: true });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar confirmação de ban.', ephemeral: true });
            return;
        }
        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60_000, max: 1 });
        collector.on("collect", async (btn) => {
            if (btn.user.id !== author.id) {
                await btn.reply({ content: "Apenas quem iniciou o comando pode confirmar.", ephemeral: true });
                return;
            }
            await btn.deferUpdate();
            if (btn.customId === "confirm_ban") {
                // perform ban
                await guild.members.ban(member.id, { reason: `${motivo} — por ${author.tag}` }).catch(async (err) => {
                    await safeInteractionReply(interaction, { content: `Erro ao banir: ${String(err)}`, ephemeral: true });
                });
                // increment staff ban counter in guild collection (without changing schema)
                try {
                    await db.guilds.collection.updateOne({ id: guild.id }, { $inc: { [`staff.${author.id}.bans`]: 1 } }, { upsert: true });
                }
                catch (e) {
                    // ignore
                }
                const guildData = await db.guilds.findOne({ id: guild.id });
                const registrorank = guildData?.staff?.[author.id]?.bans ?? 1;
                const resultEmbed = new EmbedBuilder()
                    .setAuthor({ name: 'Sistema de Banimentos', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                    .setColor(0xff0000)
                    .addFields({ name: `👤 Usuário Banido`, value: `> ${member} \`${(member.user && member.user.tag) || String(member.id)}\``, inline: true }, { name: `⠀`, value: `⠀`, inline: true }, { name: `👤 Staffer`, value: `> ${author} \`${author.tag}\``, inline: true }, { name: `🧾 Motivo`, value: `> ${motivo}`, inline: true })
                    .setTimestamp()
                    .setFooter({ text: `• ${author.username} baniu ${registrorank} usuários.`, iconURL: guild.iconURL({ extension: "png" }) || undefined });
                await safeInteractionReply(interaction, { embeds: [resultEmbed] });
                await msg.delete().catch(() => { });
                // envia para canal unificado de logs de comandos, se configurado
                await sendCommandLog(guild, { embeds: [resultEmbed] });
                return;
            }
            if (btn.customId === "cancel_ban") {
                await msg.delete().catch(() => { });
                await safeInteractionReply(interaction, { content: "Ação cancelada.", ephemeral: true });
                return;
            }
        });
        collector.on("end", async () => {
            try {
                row.components.forEach((c) => c.setDisabled(true));
                await msg.edit({ components: [row] }).catch(() => { });
            }
            catch { }
        });
        return;
    }
});
