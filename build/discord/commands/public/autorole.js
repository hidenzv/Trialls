import { createCommand } from '#base';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { qdb } from '#database';
import { setAndCache, cachedGet } from '../../../database/guildCache.js';
const db = qdb;
export default createCommand({
    name: 'autorole',
    description: 'Painel de autorole — configure cargo e ative/desative o autorole',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.ManageGuild],
    options: [
        { name: 'panel', description: 'Abrir painel de controle', type: 1 },
        { name: 'setrole', description: 'Definir cargo que será atribuído automaticamente', type: 1, options: [{ name: 'role', description: 'Cargo', type: 8, required: true }] },
    ],
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild) {
            await interaction.reply({ content: 'Comando apenas em servidor.', ephemeral: true });
            return;
        }
        const sub = interaction.options.getSubcommand(false) ?? 'panel';
        const autorole = (await db.get(`autorole_${guild.id}`)) || {};
        const autoroleEnabled = Boolean(autorole.enabled);
        const autoroleRoleId = autorole.role || null;
        const autoroleRole = autoroleRoleId ? guild.roles.cache.get(autoroleRoleId) : null;
        if (sub === 'setrole') {
            const role = interaction.options.getRole('role', true);
            if (role.position >= (guild.members.me?.roles.highest.position ?? 0)) {
                await interaction.reply({ content: 'Meu cargo precisa ser superior ao cargo que você está tentando setar.', ephemeral: true });
                return;
            }
            await setAndCache(`autorole_${guild.id}.role`, role.id);
            await interaction.reply({ content: `✅ Cargo ${role} definido para autorole.`, ephemeral: true });
            return;
        }
        const embed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de Auto Role' })
            .addFields({ name: 'Status', value: `> \`${autoroleEnabled ? 'Ativo' : 'Inativo'}\``, inline: false }, { name: 'Cargo', value: autoroleRole ? `> ${autoroleRole}` : '> `Nenhum cargo definido`', inline: false })
            .setColor('Blurple')
            .setFooter({ text: ` ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
        const btnEnable = new ButtonBuilder().setCustomId('autorole-enable').setLabel('Ativar').setStyle(ButtonStyle.Success).setDisabled(autoroleEnabled);
        const btnDisable = new ButtonBuilder().setCustomId('autorole-disable').setLabel('Desativar').setStyle(ButtonStyle.Danger).setDisabled(!autoroleEnabled);
        const btnSetRole = new ButtonBuilder().setCustomId('autorole-setrole').setLabel('Setar cargo').setStyle(ButtonStyle.Secondary);
        const row = new ActionRowBuilder().addComponents(btnEnable, btnDisable, btnSetRole);
        const reply = await safeInteractionReply(interaction, { embeds: [embed], components: [row], ephemeral: true });
        if (!reply) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar o painel de autorole.', ephemeral: true });
            return;
        }
        const collector = reply.createMessageComponentCollector({ componentType: ComponentType.Button, time: 120_000 });
        collector.on('collect', async (btnInt) => {
            if (btnInt.user.id !== interaction.user.id)
                return btnInt.reply({ content: 'Apenas o autor do comando pode interagir.', ephemeral: true });
            if (btnInt.customId === 'autorole-enable') {
                if (!autoroleRoleId)
                    return btnInt.reply({ content: 'Defina antes o cargo com `/autorole setrole`.', ephemeral: true });
                await setAndCache(`autorole_${guild.id}.enabled`, true);
                await btnInt.update({ content: undefined, embeds: [EmbedBuilder.from(embed).setFields({ name: 'Status', value: '> `Ativo`', inline: false })], components: [] }).catch(() => null);
            }
            if (btnInt.customId === 'autorole-disable') {
                await setAndCache(`autorole_${guild.id}.enabled`, false);
                await btnInt.update({ content: undefined, embeds: [EmbedBuilder.from(embed).setFields({ name: 'Status', value: '> `Inativo`', inline: false })], components: [] }).catch(() => null);
            }
            if (btnInt.customId === 'autorole-setrole') {
                await btnInt.reply({ content: 'Use o subcomando `/autorole setrole @role` para definir o cargo.', ephemeral: true });
            }
        });
        collector.on('end', async () => { await reply.edit({ components: [] }).catch(() => null); });
        return;
    }
});
