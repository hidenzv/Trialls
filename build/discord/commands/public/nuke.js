import { createCommand } from '#base';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { sendCommandLog } from '#functions';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder, PermissionsBitField } from 'discord.js';
import { db } from '../../../database/index.js';
import { QuickDB } from 'quick.db';
import { safeSend } from '../../utils/discordSafe.js';
// cooldowns em memória: chave = `${guildId}:${userId}` -> timestamp ms do último uso
const nukeCooldowns = new Map();
const NUKE_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutos
createCommand({
    name: 'nuke',
    description: 'Exclui o canal atual e recria um novo com as mesmas configurações',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionsBitField.Flags.Administrator],
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        // cooldown: impedir reuso do comando por 5 minutos
        if (guild) {
            const key = `${guild.id}:${author.id}`;
            const last = nukeCooldowns.get(key);
            const now = Date.now();
            if (last && now - last < NUKE_COOLDOWN_MS) {
                const remaining = Math.ceil((NUKE_COOLDOWN_MS - (now - last)) / 1000);
                await interaction.reply({ content: `Você já usou o comando recentemente. Aguarde ${remaining}s antes de usar novamente.`, ephemeral: true });
                return;
            }
        }
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const perms = interaction.memberPermissions ?? interaction.member?.permissions;
        if (!perms || !perms.has(PermissionsBitField.Flags.Administrator)) {
            await interaction.reply({ content: 'Você precisa da permissão `ADMINISTRATOR`.', ephemeral: true });
            return;
        }
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('confirm_nuke').setLabel('Confirmar Nuke').setStyle(ButtonStyle.Danger), new ButtonBuilder().setCustomId('cancel_nuke').setLabel('Cancelar').setStyle(ButtonStyle.Secondary));
        const confirmationEmbed = new EmbedBuilder()
            .setAuthor({ name: `Sistema de Nuke`, iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setColor('Yellow')
            .setDescription('Tem certeza que deseja nukar este canal? Esta ação é irreversível!')
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
        const msg = await safeInteractionReply(interaction, { embeds: [confirmationEmbed], components: [row], fetchReply: true });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar confirmação.', ephemeral: true });
            return;
        }
        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 15_000 });
        collector.on('collect', async (btn) => {
            if (btn.user.id !== author.id) {
                await btn.reply({ content: 'Apenas quem iniciou o comando pode confirmar.', ephemeral: true });
                return;
            }
            if (btn.customId === 'confirm_nuke') {
                await btn.deferUpdate();
                try {
                    const oldChannel = interaction.channel;
                    const isText = typeof oldChannel?.isTextBased === 'function' ? oldChannel.isTextBased() : (oldChannel && oldChannel.type && ['GUILD_TEXT', 'GUILD_NEWS', 'GUILD_PUBLIC_THREAD', 'GUILD_PRIVATE_THREAD', 'GUILD_NEWS_THREAD', 'GUILD_FORUM'].includes(String((oldChannel.type || '').toString()).toUpperCase()));
                    if (!oldChannel || !isText) {
                        await safeInteractionReply(interaction, { content: 'Canal inválido para nuke.', ephemeral: true });
                        return;
                    }
                    const newChannel = await oldChannel.clone({ reason: `Nuke por ${author.tag}` });
                    await oldChannel.delete(`Nuke por ${author.tag}`).catch(() => null);
                    const nukedEmbed = new EmbedBuilder()
                        .setAuthor({ name: `Sistema de Nuke`, iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                        .setColor('Green')
                        .setDescription(`Nukado 🧨 por ${author}`)
                        .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined })
                        .setTimestamp();
                    await newChannel.send({ embeds: [nukedEmbed] }).catch(() => null);
                    // marcar cooldown para o usuário neste guild
                    try {
                        if (guild)
                            nukeCooldowns.set(`${guild.id}:${author.id}`, Date.now());
                    }
                    catch (_) { }
                    // Increment staff nukes counter in guild collection
                    try {
                        await db.guilds.collection.updateOne({ id: guild.id }, { $inc: { [`staff.${author.id}.nukes`]: 1 } }, { upsert: true });
                    }
                    catch (e) {
                        // ignore
                    }
                    // prepare log embed (punishment log)
                    const logEmbed = new EmbedBuilder()
                        .setColor('Red')
                        .setAuthor({ name: `Sistema de Nuke`, iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                        .addFields({ name: 'Canal Apagado', value: `${oldChannel.name} (\`${oldChannel.id}\`)`, inline: false }, { name: 'Nukado por', value: `${author.tag} | ${author} (\`${author.id}\`)`, inline: false }, { name: 'Data do Nuke', value: `<t:${Math.floor(Date.now() / 1000)}:R>`, inline: false })
                        .setTimestamp()
                        .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
                    // envia para canal unificado de logs de comandos/punição
                    await sendCommandLog(guild, { embeds: [logEmbed] }).catch(() => null);
                    // também envia para canal de logs de punição (defense logs), se configurado
                    try {
                        const qdb = new QuickDB();
                        const logId = (await qdb.get(`defense_${guild.id}.log`)) || (await qdb.get(`log_ant_puni${guild.id}`));
                        const logs = logId ? guild.channels.cache.get(String(logId)) : undefined;
                        if (logs && logs.isTextBased())
                            await safeSend(logs, { embeds: [logEmbed] }).catch(() => null);
                    }
                    catch (e) {
                        // ignore quick.db errors
                    }
                }
                catch (error) {
                    console.error('Erro ao nukar o canal:', error);
                    const errorEmbed = new EmbedBuilder().setColor('Red').setDescription('Ocorreu um erro ao nukar o canal.');
                    await safeInteractionReply(interaction, { embeds: [errorEmbed], ephemeral: true }).catch(() => null);
                }
                return;
            }
            if (btn.customId === 'cancel_nuke') {
                await btn.update({ embeds: [new EmbedBuilder().setColor('Blue').setDescription('Nuke cancelado.')], components: [] });
                return;
            }
        });
        collector.on('end', async (collected) => {
            try {
                if (collected.size === 0) {
                    await msg.edit({ embeds: [new EmbedBuilder().setColor('Grey').setDescription('Tempo expirado. Nuke cancelado.')], components: [] }).catch(() => null);
                }
                else {
                    // disable buttons after interaction
                    const disabledRow = row;
                    disabledRow.components.forEach((c) => c.setDisabled(true));
                    await msg.edit({ components: [disabledRow] }).catch(() => null);
                }
            }
            catch { }
        });
        return;
    }
});
