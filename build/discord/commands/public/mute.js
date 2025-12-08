import { createCommand } from '#base';
import { sendCommandLog } from '#functions';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ApplicationCommandType, EmbedBuilder, PermissionsBitField } from 'discord.js';
import ms from 'ms';
createCommand({
    name: 'mute',
    description: 'Aplicar timeout em um usuário',
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: 'usuario', description: 'Usuário a ser mutado', type: 6, required: true },
        { name: 'tempo', description: 'Tempo do mute (ex: 30m)', type: 3, required: false },
        { name: 'motivo', description: 'Motivo do mute', type: 3, required: false }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        const member = interaction.options.getMember('usuario');
        const tempo = interaction.options.getString('tempo') ?? '30m';
        const motivo = interaction.options.getString('motivo') ?? 'Sem motivo';
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        if (!memberPerms || !memberPerms.has(PermissionsBitField.Flags.ManageMessages)) {
            await interaction.reply({ content: 'Você precisa da permissão `Gerenciar Mensagens`.', ephemeral: true });
            return;
        }
        if (!member) {
            await interaction.reply({ content: 'Não encontrei o usuário informado.', ephemeral: true });
            return;
        }
        if (!/^[0-9]+[smhd]$/.test(tempo)) {
            await interaction.reply({ content: 'Tempo inválido. Use por exemplo `30s`, `10m`, `2h` ou `1d`.', ephemeral: true });
            return;
        }
        // logs unificados via slot 'comandos'
        const duracao = ms(tempo);
        await member.timeout(duracao, motivo).catch(async (err) => {
            await interaction.reply({ content: `Erro ao aplicar timeout: ${String(err)}`, ephemeral: true });
            return;
        });
        const embedPublic = new EmbedBuilder()
            .setAuthor({ name: `Sistema de Mute`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp` })
            .setColor('Red')
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
            .setTimestamp()
            .addFields({ name: `👤 Usuário Punido`, value: `> ${member} \`${member.user.tag}\``, inline: true }, { name: `⠀`, value: `⠀`, inline: true }, { name: `👤 Staffer`, value: `> ${author} \`${author.tag}\``, inline: true }, { name: `⌚ Tempo`, value: `> \`${tempo}\``, inline: true }, { name: `⠀`, value: `⠀`, inline: true }, { name: `🧾 Motivo`, value: `> ${motivo}`, inline: true });
        const reply = await safeInteractionReply(interaction, { embeds: [embedPublic], fetchReply: true });
        if (!reply) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar mensagem de mute.', ephemeral: true }).catch(() => null);
        }
        else {
            setTimeout(() => reply?.delete?.().catch(() => { }), 10000);
        }
        await sendCommandLog(guild, { embeds: [embedPublic] });
        return;
    }
});
