import { createCommand } from "#base";
import { sendCommandLog } from "#functions";
import { safeInteractionReply, safeFetchMessages } from '../../utils/discordSafe.js';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, PermissionsBitField } from "discord.js";
createCommand({
    name: 'clear',
    description: 'Apagar mensagens em massa do canal',
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: 'quantidade', description: 'Quantidade de mensagens a apagar (1-99)', type: 4, required: true }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        const quantidade = interaction.options.getInteger('quantidade') ?? 0;
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        if (!memberPerms || !memberPerms.has(PermissionsBitField.Flags.ManageMessages)) {
            await interaction.reply({ content: 'Você precisa da permissão `Gerenciar Mensagens`.', ephemeral: true });
            return;
        }
        if (quantidade <= 0 || quantidade > 99) {
            const uso = new EmbedBuilder()
                .setAuthor({ name: 'Sistema de Limpeza', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setDescription('Insira um número entre 1 e 99')
                .setColor('Red')
                .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
            await interaction.reply({ embeds: [uso], ephemeral: true });
            return;
        }
        const clearButtonRow = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('confirm_clear').setLabel('Sim').setStyle(ButtonStyle.Success), new ButtonBuilder().setCustomId('cancel_clear').setLabel('Não').setStyle(ButtonStyle.Danger));
        const confirmacao = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de Limpeza', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setDescription(`Tem certeza que vai apagar **${quantidade}** mensagens deste canal?`)
            .setColor('Red')
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
        const replyMsg = await safeInteractionReply(interaction, { embeds: [confirmacao], components: [clearButtonRow], fetchReply: true });
        if (!replyMsg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar confirmação de limpeza.', ephemeral: true });
            return;
        }
        const collector = replyMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60000, max: 1 });
        collector.on('collect', async (btn) => {
            if (btn.user.id !== author.id) {
                await btn.reply({ content: 'Apenas o autor do comando pode confirmar.', ephemeral: true });
                return;
            }
            await btn.deferUpdate();
            if (btn.customId === 'confirm_clear') {
                // perform bulk delete
                const now = new Date();
                const before = new Date();
                before.setDate(now.getDate() - 14);
                const fetched = (await safeFetchMessages(interaction.channel, { limit: quantidade + 1 }) || await interaction.channel?.messages.fetch({ limit: quantidade + 1 }).catch(() => null));
                if (fetched) {
                    const messagesToDelete = fetched.filter((m) => m.createdTimestamp > before.getTime());
                    await interaction.channel.bulkDelete(messagesToDelete, true).catch(() => { });
                }
                const clear = new EmbedBuilder()
                    .setAuthor({ name: 'Sistema de Limpeza', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                    .addFields({ name: 'Author:', value: `> ${author} \`${author.tag}\``, inline: true }, { name: 'Mensagens apagadas:', value: `> ${quantidade}`, inline: true })
                    .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
                    .setColor('Red');
                const sent = await safeInteractionReply(interaction, { embeds: [clear], fetchReply: true });
                // log no canal unificado de comandos, se existir
                await sendCommandLog(guild, { embeds: [clear] });
                if (sent)
                    setTimeout(() => sent.delete().catch(() => { }), 5000);
                return;
            }
            if (btn.customId === 'cancel_clear') {
                const cancelEmbed = new EmbedBuilder()
                    .setAuthor({ name: 'Sistema de Limpeza', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                    .setDescription('Ação cancelada, nenhuma mensagem foi apagada.')
                    .setColor('Red')
                    .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
                const edited = await replyMsg.edit({ embeds: [cancelEmbed], components: [] }).catch(() => { });
                setTimeout(() => edited?.delete?.().catch(() => { }), 5000);
                return;
            }
        });
        collector.on('end', async () => {
            try {
                clearButtonRow.components.forEach((c) => c.setDisabled(true));
                await replyMsg.edit({ components: [clearButtonRow] }).catch(() => { });
            }
            catch { }
        });
        return;
    },
});
