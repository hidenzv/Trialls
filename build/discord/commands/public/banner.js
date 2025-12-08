import { createCommand } from "#base";
import { safeInteractionReply } from '../../utils/discordSafe.js';
import axios from "axios";
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, EmbedBuilder } from "discord.js";
createCommand({
    name: "banner",
    description: "Veja o banner global do usuário, banner do servidor ou banner do usuário dentro do servidor",
    options: [
        { name: 'usuario', description: 'Mencionar usuário para ver o banner', type: 6, required: false }
    ],
    type: ApplicationCommandType.ChatInput,
    async run(interaction) {
        const guild = interaction.guild;
        const targetUser = interaction.options?.getUser('usuario') ?? interaction.user;
        const user = targetUser;
        const member = guild ? await guild.members.fetch(targetUser.id).catch(() => null) : null;
        // --- FUNÇÃO PARA PEGAR BANNER GLOBAL DO USUÁRIO ---
        const fetchUserData = async (id) => {
            const res = await axios.get(`https://discord.com/api/users/${id}`, {
                headers: { Authorization: `Bot ${interaction.client.token}` }
            });
            return res.data;
        };
        // Buscar banner global
        const data = await fetchUserData(user.id);
        const banner = data.banner;
        let globalBannerURL = null;
        if (banner) {
            const ext = banner.startsWith("a_") ? ".gif" : ".png";
            globalBannerURL = `https://cdn.discordapp.com/banners/${user.id}/${banner}${ext}?size=4096`;
        }
        // --- BANNER DO SERVIDOR ---
        const serverBannerURL = guild?.banner
            ? `https://cdn.discordapp.com/banners/${guild.id}/${guild.banner}.png?size=4096`
            : null;
        // --- BANNER DO USUÁRIO NO SERVIDOR ---
        const memberBannerURL = member?.banner
            ? member.bannerURL({ size: 4096, extension: "png" })
            : null;
        // EMBED GLOBAL
        const globalEmbed = new EmbedBuilder()
            .setTitle(`🖼️ Banner global de ${user.username}`)
            .setColor(0x5865F2)
            .setFooter({ text: `ID: ${user.id}` });
        if (globalBannerURL) {
            globalEmbed
                .setDescription(`Clique [aqui](${globalBannerURL}) para baixar o banner.`)
                .setImage(globalBannerURL);
        }
        else {
            globalEmbed.setDescription("❌ Este usuário não possui banner global.");
        }
        // EMBED SERVER
        const serverEmbed = new EmbedBuilder()
            .setTitle(`🌆 Banner do servidor: ${guild?.name}`)
            .setColor(0x5865F2);
        if (serverBannerURL) {
            serverEmbed
                .setDescription(`Clique [aqui](${serverBannerURL}) para baixar o banner.`)
                .setImage(serverBannerURL);
        }
        else {
            serverEmbed.setDescription("❌ Este servidor não possui banner configurado.");
        }
        // EMBED MEMBER BANNER
        const memberEmbed = new EmbedBuilder()
            .setTitle(`🏷️ Banner de ${user.username} neste servidor`)
            .setColor(0x5865F2);
        if (memberBannerURL) {
            memberEmbed
                .setDescription(`Clique [aqui](${memberBannerURL}) para baixar.`)
                .setImage(memberBannerURL);
        }
        else {
            memberEmbed.setDescription("❌ Este usuário não possui banner dentro deste servidor.");
        }
        // BOTÕES
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder()
            .setCustomId("banner_global")
            .setLabel("Banner Global")
            .setStyle(ButtonStyle.Primary), new ButtonBuilder()
            .setCustomId("banner_member")
            .setLabel("Banner no Servidor")
            .setStyle(ButtonStyle.Success));
        // Envio inicial
        const msg = await safeInteractionReply(interaction, {
            embeds: [globalEmbed],
            components: [row],
            ephemeral: false,
            fetchReply: true
        });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar mensagem de banner.', ephemeral: true });
            return;
        }
        // Coletor de botões
        const collector = msg.createMessageComponentCollector({ time: 60_000 });
        collector.on("collect", async (btn) => {
            if (btn.user.id !== interaction.user.id) {
                await btn.reply({
                    content: "Apenas quem executou o comando pode usar estes botões.",
                    ephemeral: true
                });
                return;
            }
            if (btn.customId === "banner_global") {
                await btn.update({ embeds: [globalEmbed], components: [row] });
                return;
            }
            if (btn.customId === "banner_member") {
                if (!member) {
                    await btn.reply({ content: 'Usuário não está neste servidor ou não foi possível obter informações de membro.', ephemeral: true });
                    return;
                }
                await btn.update({ embeds: [memberEmbed], components: [row] });
                return;
            }
            return;
        });
    }
});
