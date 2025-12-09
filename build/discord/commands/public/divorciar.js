import { createCommand } from "#base";
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
import { getQuickDB } from "#database/quickAdapter.js";
import { safeInteractionReply } from '../../utils/discordSafe.js';
const db = getQuickDB();
createCommand({
    name: "divorciar",
    description: "Iniciar um divórcio do seu parceiro(a)",
    type: ApplicationCommandType.ChatInput,
    options: [{ name: "usuario", description: "Usuário com quem deseja se divorciar", type: 6, required: true }],
    async run(interaction) {
        const author = interaction.user;
        const target = interaction.options.getUser("usuario");
        const guildId = interaction.guildId;
        const authorKey = `casou_2_${guildId}:${author.id}`;
        const targetKey = `casou_2_${guildId}:${target.id}`;
        let partnerId = await db.get(authorKey);
        const legacyAuthor = await db.get("casou_2" + author.id);
        if (!partnerId && legacyAuthor) {
            await db.set(authorKey, legacyAuthor);
            partnerId = legacyAuthor;
        }
        if (!partnerId) {
            await interaction.reply({ content: "Você não está casado(a).", ephemeral: true });
            return;
        }
        if (partnerId !== target.id) {
            await interaction.reply({ content: "Você não é casado(a) com este usuário.", ephemeral: true });
            return;
        }
        const embed = new EmbedBuilder()
            .setAuthor({ name: `Casamentos`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1050242323289755678/5717D698-B921-4655-B348-25E65F5BCBC6.png` })
            .setDescription(`Tem certeza que deseja se divorciar de ${target}?`)
            .setColor(0xff0000)
            .setFooter({ text: `• ${interaction.guild?.name}`, iconURL: interaction.guild?.iconURL({ extension: "png" }) || undefined });
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("divorce").setLabel("Divorciar").setStyle(ButtonStyle.Danger).setEmoji("💔"), new ButtonBuilder().setCustomId("cancel").setLabel("Cancelar").setStyle(ButtonStyle.Secondary));
        const msg = await safeInteractionReply(interaction, { embeds: [embed], components: [row], fetchReply: true });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar a solicitação de divórcio.', ephemeral: true });
            return;
        }
        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60_000 });
        collector.on("collect", async (btn) => {
            if (btn.customId === "divorce" && btn.user.id === author.id) {
                await btn.deferUpdate();
                await db.delete(authorKey);
                await db.delete(targetKey);
                await db.delete(`tempo_1_${guildId}:${author.id}`);
                await db.delete(`tempo_1_${guildId}:${target.id}`);
                await db.delete(`tempo_1_epoch_${guildId}:${author.id}`);
                await db.delete(`tempo_1_epoch_${guildId}:${target.id}`);
                // Update index: remove users
                const idxKey = `marriage_index_${guildId}`;
                const currentIdx = (await db.get(idxKey)) || [];
                const nextIdx = currentIdx.filter(id => id !== author.id && id !== target.id);
                await db.set(idxKey, nextIdx);
                await safeInteractionReply(interaction, { embeds: [new EmbedBuilder().setDescription(`${author} e ${target} agora estão divorciados.`).setColor(0xff4444)] });
                collector.stop();
            }
            if (btn.customId === "cancel" && btn.user.id === author.id) {
                await btn.deferUpdate();
                await safeInteractionReply(interaction, { embeds: [new EmbedBuilder().setDescription(`${author} cancelou o pedido de divórcio.`).setColor(0x999999)] });
                collector.stop();
            }
        });
    }
});
