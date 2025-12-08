import { createCommand } from '#base';
import { sendCommandLog } from '#functions';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ApplicationCommandType, EmbedBuilder, PermissionsBitField } from 'discord.js';
createCommand({
    name: 'unmute',
    description: 'Remover timeout de um usu�rio',
    type: ApplicationCommandType.ChatInput,
    options: [{ name: 'usuario', description: 'Usu�rio a ser desmutado', type: 6, required: true }],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        const member = interaction.options.getMember('usuario');
        if (!guild) {
            await interaction.reply({ content: 'Comando dispon�vel apenas em servidores.', ephemeral: true });
            return;
        }
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        if (!memberPerms || !memberPerms.has(PermissionsBitField.Flags.ManageMessages)) {
            await interaction.reply({ content: 'Voc� precisa da permiss�o `Gerenciar Mensagens`.', ephemeral: true });
            return;
        }
        if (!member) {
            await interaction.reply({ content: 'N�o encontrei o usu�rio informado.', ephemeral: true });
            return;
        }
        // logs unificados via slot 'comandos'
        await member.timeout(null).catch(async (err) => {
            await interaction.reply({ content: `Erro ao remover o timeout: ${String(err)}`, ephemeral: true });
            return;
        });
        const embed = new EmbedBuilder()
            .setAuthor({ name: `Sistema de Mute`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp` })
            .setColor('Green')
            .setFooter({ text: ` ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
            .setTimestamp()
            .addFields({ name: ` Usu�rio Desmutado`, value: `> ${member} \`${member.user.tag}\``, inline: true }, { name: ` Staffer`, value: `> ${author} \`${author.tag}\``, inline: true });
        const reply = await safeInteractionReply(interaction, { embeds: [embed], fetchReply: true });
        if (!reply) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar mensagem de desmute.', ephemeral: true }).catch(() => null);
        }
        else {
            setTimeout(() => reply?.delete?.().catch(() => { }), 10000);
        }
        await sendCommandLog(guild, { embeds: [embed] });
        return;
    }
});
