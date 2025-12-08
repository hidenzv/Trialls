import { createCommand } from '#base';
import { ApplicationCommandType, ModalBuilder, TextInputBuilder, ActionRowBuilder, TextInputStyle, EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { safeInteractionReply } from '../../utils/discordSafe.js';
createCommand({
    name: 'embed',
    description: 'Criar embed editável via modal.',
    type: ApplicationCommandType.ChatInput,
    async run(interaction) {
        // Permissão: somente administradores ou quem tem Manage Guild
        try {
            const perms = interaction.memberPermissions;
            if (!perms || !perms.has([PermissionFlagsBits.Administrator, PermissionFlagsBits.ManageGuild])) {
                return await safeInteractionReply(interaction, { content: 'Apenas administradores podem usar este comando.', ephemeral: true });
            }
        }
        catch (e) {
            // se ocorrer qualquer erro ao checar permissões, negar por segurança
            return await safeInteractionReply(interaction, { content: 'Apenas administradores podem usar este comando.', ephemeral: true });
        }
        const awaitModalSubmitManual = (client, customId, userId, time = 5 * 60 * 1000) => {
            return new Promise((resolve) => {
                const handler = (i) => {
                    try {
                        if (!i || typeof i.isModalSubmit !== 'function' || !i.isModalSubmit())
                            return;
                        if (i.customId !== customId)
                            return;
                        if (i.user?.id !== userId)
                            return;
                        client.off('interactionCreate', handler);
                        clearTimeout(timer);
                        resolve(i);
                    }
                    catch (e) {
                        // ignore
                    }
                };
                client.on('interactionCreate', handler);
                const timer = setTimeout(() => {
                    client.off('interactionCreate', handler);
                    resolve(null);
                }, time);
            });
        };
        // modal para criação do embed
        const modalId = `create_embed_modal_${interaction.id}`;
        const modal = new ModalBuilder().setCustomId(modalId).setTitle('Criar embed')
            .addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('title').setLabel('Título').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(256)), new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('description').setLabel('Descrição').setStyle(TextInputStyle.Paragraph).setRequired(false).setMaxLength(4000)), new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('color').setLabel('Cor (hex, ex: #5865F2)').setStyle(TextInputStyle.Short).setRequired(false)), new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('banner').setLabel('Banner (URL da imagem)').setStyle(TextInputStyle.Short).setRequired(false)), new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('footer').setLabel('Footer').setStyle(TextInputStyle.Short).setRequired(false).setMaxLength(1024)));
        try {
            await interaction.showModal(modal);
        }
        catch (err) {
            // se falhar ao mostrar modal, informe o usuário
            // eslint-disable-next-line no-console
            console.error('embed: erro ao mostrar modal', err);
            return await safeInteractionReply(interaction, { content: 'Erro ao abrir modal. Tente novamente.', ephemeral: true });
        }
        // aguardar submissão do modal (quem abriu)
        const submitted = await awaitModalSubmitManual(interaction.client, modalId, interaction.user.id, 5 * 60 * 1000);
        if (!submitted)
            return await safeInteractionReply(interaction, { content: 'Tempo expirado para criar embed.', ephemeral: true });
        const title = submitted.fields.getTextInputValue('title') || undefined;
        const description = submitted.fields.getTextInputValue('description') || undefined;
        const color = submitted.fields.getTextInputValue('color') || undefined;
        const banner = submitted.fields.getTextInputValue('banner') || undefined;
        const footer = submitted.fields.getTextInputValue('footer') || undefined;
        const embed = new EmbedBuilder();
        if (title)
            embed.setTitle(title);
        if (description)
            embed.setDescription(description);
        if (color) {
            try {
                embed.setColor(color);
            }
            catch (e) {
                // se cor inválida, fallback
                embed.setColor('Blurple');
            }
        }
        else {
            embed.setColor('Blurple');
        }
        if (footer)
            embed.setFooter({ text: footer });
        if (banner) {
            try {
                // validação simples
                if (typeof banner === 'string' && /^(https?:)?\/\//.test(banner))
                    embed.setImage(banner);
            }
            catch (e) {
                // ignorar imagem inválida
            }
        }
        // enviar embed no canal onde o comando foi executado (preferência)
        const targetChannel = (interaction.channel || submitted.channel);
        if (targetChannel && typeof targetChannel.send === 'function') {
            try {
                await targetChannel.send({ embeds: [embed] });
                await submitted.reply({ content: 'Embed enviado com sucesso no canal.', ephemeral: true }).catch(() => null);
            }
            catch (err) {
                // se falhar ao enviar no canal, tentar responder ao modal com a embed
                // eslint-disable-next-line no-console
                console.error('embed: erro ao enviar no canal, respondendo ao modal como fallback', err);
                try {
                    await submitted.reply({ embeds: [embed], ephemeral: false });
                }
                catch (_) {
                    await submitted.reply({ content: 'Erro ao enviar embed.', ephemeral: true }).catch(() => null);
                }
            }
        }
        else {
            // se não houver canal disponível, responder ao modal com a embed
            await submitted.reply({ embeds: [embed], ephemeral: false }).catch(() => null);
        }
    }
});
