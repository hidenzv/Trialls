import { createCommand } from "#base";
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
createCommand({
    name: "avatar",
    description: "Veja o avatar de um usuário",
    type: ApplicationCommandType.ChatInput,
    options: [
        {
            name: "usuario",
            description: "Selecione um usuário (opcional)",
            type: 6, // USER
            required: false
        }
    ],
    async run(interaction) {
        const user = interaction.options.getUser("usuario") ||
            interaction.user;
        const member = interaction.guild?.members.cache.get(user.id) ||
            await interaction.guild?.members.fetch(user.id).catch(() => null);
        const globalAvatar = user.displayAvatarURL({ size: 1024, extension: "png" });
        const serverAvatar = member?.displayAvatarURL({ size: 1024, extension: "png" }) || null;
        // embed inicial → avatar global
        const embed = new EmbedBuilder()
            .setTitle(`Avatar de ${user.username}`)
            .setDescription(`Clique **[aqui](${globalAvatar})** para baixar.`)
            .setImage(globalAvatar)
            .setColor(0x5865F2)
            .setFooter({ text: `ID: ${user.id}` });
        // botões
        const buttons = new ActionRowBuilder().addComponents(new ButtonBuilder()
            .setCustomId("global")
            .setLabel("Avatar Global")
            .setStyle(ButtonStyle.Primary), new ButtonBuilder()
            .setCustomId("server")
            .setLabel("Avatar do Servidor")
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(!serverAvatar) // desativa se não tiver avatar no servidor
        );
        const msg = await safeInteractionReply(interaction, {
            embeds: [embed],
            components: [buttons],
            ephemeral: false,
            fetchReply: true
        });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar mensagem de avatar.', ephemeral: true });
            return;
        }
        // coletor de botões
        const collector = msg.createMessageComponentCollector({
            componentType: ComponentType.Button,
            time: 60_000
        });
        collector.on("collect", async (btn) => {
            if (btn.user.id !== interaction.user.id) {
                await btn.reply({ content: "Apenas quem usou o comando pode clicar.", ephemeral: true });
                return;
            }
            if (btn.customId === "global") {
                embed
                    .setDescription(`Clique **[aqui](${globalAvatar})** para baixar.`)
                    .setImage(globalAvatar);
                await btn.update({ embeds: [embed], components: [buttons] });
                return;
            }
            if (btn.customId === "server") {
                embed
                    .setDescription(`Clique **[aqui](${serverAvatar})** para baixar.`)
                    .setImage(serverAvatar);
                await btn.update({ embeds: [embed], components: [buttons] });
                return;
            }
            return;
        });
        collector.on("end", () => {
            buttons.components.forEach(b => b.setDisabled(true));
            msg.edit({ components: [buttons] }).catch(() => { });
        });
    }
});
