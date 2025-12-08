import { createCommand } from "#base";
import { sendCommandLog } from "#functions";
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, PermissionsBitField } from "discord.js";
import { safeInteractionReply } from '../../utils/discordSafe.js';
import ms from "ms";
createCommand({
    name: "lock",
    description: "Trancar um canal por um tempo",
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: 'tempo', description: 'Tempo para manter trancado (ex: 15m, 1h)', type: 3, required: false }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        const tempo = interaction.options.getString('tempo') ?? '15m';
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        if (!memberPerms || !memberPerms.has(PermissionsBitField.Flags.ManageGuild)) {
            await interaction.reply({ content: 'Você precisa da permissão `Gerenciar Servidor`.', ephemeral: true });
            return;
        }
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('unlock').setLabel('Destrancar').setStyle(ButtonStyle.Danger));
        const trancado = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de Lock', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setDescription(`Canal Trancado 🔒\n\n**Tempo:**\n${tempo}`)
            .setColor('Red')
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
            .setTimestamp();
        // set SEND_MESSAGES false for everyone
        await interaction.channel.permissionOverwrites.edit(guild.id, { SEND_MESSAGES: false }).catch(() => { });
        const msg = await safeInteractionReply(interaction, { embeds: [trancado], components: [row], fetchReply: true });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar mensagem de lock.', ephemeral: true });
            return;
        }
        await sendCommandLog(guild, { embeds: [trancado] });
        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60000, max: 1 });
        collector.on('collect', async (btn) => {
            if (!btn.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild)) {
                await btn.reply({ content: 'Você precisa da permissão `Gerenciar Servidor`.', ephemeral: true });
                return;
            }
            await btn.deferUpdate();
            await interaction.channel.permissionOverwrites.edit(guild.id, { SEND_MESSAGES: true }).catch(() => { });
            const destrancado = new EmbedBuilder()
                .setAuthor({ name: 'Sistema de Lock', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setDescription(`🔓 ${interaction.channel} foi **Destrancado**`)
                .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
                .setColor('Green')
                .setTimestamp();
            await msg.edit({ embeds: [destrancado], components: [] }).catch(() => { });
            await sendCommandLog(guild, { embeds: [destrancado] });
        });
        // auto unlock after tempo
        setTimeout(async () => {
            await interaction.channel.permissionOverwrites.edit(guild.id, { SEND_MESSAGES: true }).catch(() => { });
            const destrancado2 = new EmbedBuilder()
                .setAuthor({ name: `${author.username}`, iconURL: author.displayAvatarURL({ extension: 'png' }) })
                .setDescription(`🔓 ${interaction.channel} foi **Destrancado**`)
                .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
                .setColor('Green')
                .setTimestamp();
            await msg.edit({ embeds: [destrancado2], components: [] }).catch(() => { });
            await sendCommandLog(guild, { embeds: [destrancado2] });
        }, ms(tempo));
        return;
    },
});
