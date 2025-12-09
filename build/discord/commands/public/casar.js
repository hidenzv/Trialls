import { createCommand } from "#base";
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { getQuickDB } from '#database/quickAdapter.js';
const db = getQuickDB();
createCommand({
    name: "casar",
    description: "Propor casamento a outro usuário",
    type: ApplicationCommandType.ChatInput,
    options: [{ name: "usuario", description: "Usuário que você quer casar", type: 6, required: true }],
    async run(interaction) {
        const author = interaction.user;
        const target = interaction.options.getUser("usuario");
        const guildId = interaction.guildId;
        if (target.id === author.id) {
            await interaction.reply({ content: "Você não pode se casar consigo mesmo(a).", ephemeral: true });
            return;
        }
        // Prefer per-guild keys; migrate from legacy if found
        const authorKey = `casou_2_${guildId}:${author.id}`;
        const targetKey = `casou_2_${guildId}:${target.id}`;
        let authorPartner = await db.get(authorKey);
        let targetPartner = await db.get(targetKey);
        const legacyAuthor = await db.get("casou_2" + author.id);
        const legacyTarget = await db.get("casou_2" + target.id);
        if (!authorPartner && legacyAuthor) {
            await db.set(authorKey, legacyAuthor);
            authorPartner = legacyAuthor;
        }
        if (!targetPartner && legacyTarget) {
            await db.set(targetKey, legacyTarget);
            targetPartner = legacyTarget;
        }
        if (authorPartner) {
            await interaction.reply({ content: "Você já está casado(a).", ephemeral: true });
            return;
        }
        if (targetPartner) {
            await interaction.reply({ content: "O usuário já está casado(a).", ephemeral: true });
            return;
        }
        const embed = new EmbedBuilder()
            .setAuthor({ name: `Casamentos`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1050242323289755678/5717D698-B921-4655-B348-25E65F5BCBC6.png` })
            .setDescription(`${author} quer casar com você, ${target}. Aceita?`)
            .setColor(0xfc99e1)
            .setFooter({ text: `• ${interaction.guild?.name}`, iconURL: interaction.guild?.iconURL({ extension: "png" }) || undefined });
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("marry").setLabel("Casar").setStyle(ButtonStyle.Success).setEmoji("❤️"), new ButtonBuilder().setCustomId("recuse").setLabel("Recusar").setStyle(ButtonStyle.Danger).setEmoji("😭"), new ButtonBuilder().setCustomId("cancel").setLabel("Cancelar").setStyle(ButtonStyle.Secondary));
        const msg = await safeInteractionReply(interaction, { content: `${target}`, embeds: [embed], components: [row], fetchReply: true });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar proposta de casamento.', ephemeral: true });
            return;
        }
        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60_000 });
        collector.on("collect", async (btn) => {
            if (btn.customId === "marry" && btn.user.id === target.id) {
                await btn.deferUpdate();
                const now = Date.now();
                await db.set(authorKey, target.id);
                await db.set(targetKey, author.id);
                await db.set(`tempo_1_${guildId}:${author.id}`, `<t:${Math.floor(now / 1000)}:R>`);
                await db.set(`tempo_1_${guildId}:${target.id}`, `<t:${Math.floor(now / 1000)}:R>`);
                await db.set(`tempo_1_epoch_${guildId}:${author.id}`, Math.floor(now / 1000));
                await db.set(`tempo_1_epoch_${guildId}:${target.id}`, Math.floor(now / 1000));
                // Index per guild for purge
                const idxKey = `marriage_index_${guildId}`;
                const currentIdx = (await db.get(idxKey)) || [];
                const nextIdx = Array.from(new Set([...currentIdx, author.id, target.id]));
                await db.set(idxKey, nextIdx);
                await safeInteractionReply(interaction, { embeds: [new EmbedBuilder().setDescription(`${author} e ${target} estão casados! 🎉`).setColor(0x00ff00)] });
                collector.stop();
            }
            if (btn.customId === "recuse" && btn.user.id === target.id) {
                await btn.deferUpdate();
                await safeInteractionReply(interaction, { embeds: [new EmbedBuilder().setDescription(`${target} recusou a proposta.`).setColor(0xff0000)] });
                collector.stop();
            }
            if (btn.customId === "cancel" && btn.user.id === author.id) {
                await btn.deferUpdate();
                await safeInteractionReply(interaction, { embeds: [new EmbedBuilder().setDescription(`${author} cancelou a proposta.`).setColor(0x999999)] });
                collector.stop();
            }
        });
    }
});
