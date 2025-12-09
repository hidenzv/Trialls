import { createCommand } from '#base';
import { sendCommandLog } from '#functions';
import { safeFetchMessages, safeSend } from '../../utils/discordSafe.js';
import { getQuickDB } from '#database/quickAdapter.js';
import fs from 'fs';
import path from 'path';
import { ApplicationCommandType, EmbedBuilder, PermissionsBitField, AttachmentBuilder } from 'discord.js';
const qdb = getQuickDB();
// cooldowns em memória para purge: chave = `${guildId}:${userId}` -> timestamp ms do último uso
const purgeCooldowns = new Map();
const PURGE_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutos por padrão
createCommand({
    name: 'purge',
    description: 'Apaga rapidamente suas mensagens no canal vigente',
    type: ApplicationCommandType.ChatInput,
    async run(interaction) {
        const guild = interaction.guild;
        const author = interaction.user;
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const memberPerms = (interaction.memberPermissions ?? interaction.member?.permissions);
        const member = interaction.member;
        const boosterRoleId = guild.premiumSubscriberRole?.id;
        const isBooster = member ? Boolean(boosterRoleId && member.roles.cache.has(boosterRoleId)) : false;
        if (!memberPerms || (!memberPerms.has(PermissionsBitField.Flags.ManageMessages) && !isBooster)) {
            await interaction.reply({ content: 'Você precisa da permissão **Gerenciar Mensagens** ou ser **Booster** para usar este comando.', ephemeral: true });
            return;
        }
        // cooldown: prevenir reuso do comando por X minutos (por usuário)
        if (guild) {
            const key = `${guild.id}:${author.id}`;
            const last = purgeCooldowns.get(key);
            const now = Date.now();
            if (last && now - last < PURGE_COOLDOWN_MS) {
                const remaining = Math.ceil((PURGE_COOLDOWN_MS - (now - last)) / 1000);
                await interaction.reply({ content: `Você já usou o comando recentemente. Aguarde ${remaining}s antes de usar novamente.`, ephemeral: true });
                return;
            }
        }
        await interaction.deferReply({ ephemeral: true }).catch(() => null);
        const channel = interaction.channel;
        if (!channel || typeof channel?.isTextBased !== 'function' || !channel.isTextBased()) {
            await interaction.editReply({ content: 'Canal inválido para executar o purge.' }).catch(() => null);
            return;
        }
        // fetch and delete messages authored by the invoker up to 14 days
        let lastMessageId = null;
        let finished = false;
        let totalDeleted = 0;
        const logLines = [];
        try {
            while (!finished) {
                const fetched = (await safeFetchMessages(channel, { limit: 100, before: lastMessageId ?? undefined }) || await channel.messages.fetch({ limit: 100, before: lastMessageId ?? undefined }).catch(() => null));
                if (!fetched || fetched.size === 0)
                    break;
                const toDelete = fetched.filter((m) => m.author?.id === author.id && (Date.now() - m.createdTimestamp) <= 14 * 24 * 60 * 60 * 1000);
                if (toDelete.size > 0) {
                    for (const msg of toDelete.values()) {
                        logLines.push(`[${new Date(msg.createdTimestamp).toLocaleString()}] ${msg.author.tag} (${msg.author.id}): ${msg.content}`);
                    }
                    await channel.bulkDelete(toDelete, true).catch(() => null);
                    totalDeleted += toDelete.size;
                    await new Promise(res => setTimeout(res, 1200));
                }
                lastMessageId = fetched.last()?.id ?? null;
                if (fetched.size < 100)
                    finished = true;
            }
            // prepend header with channel and guild info to the log
            // cooldown: prevenir reuso do comando por X minutos (global por servidor)
            if (guild) {
                const key = guild.id;
                const last = purgeCooldowns.get(key);
                const now = Date.now();
                if (last && now - last < PURGE_COOLDOWN_MS) {
                    const remaining = Math.ceil((PURGE_COOLDOWN_MS - (now - last)) / 1000);
                    await interaction.reply({ content: `O comando \'purge\' já foi usado recentemente neste servidor. Aguarde ${remaining}s antes de usar novamente.`, ephemeral: true });
                    return;
                }
            }
            logLines.unshift(`Canal: ${channel.name} (${channel.id})`, `Servidor: ${guild.name} (${guild.id})`, '---');
            if (logLines.length === 0) {
                await interaction.editReply({ content: `Nenhuma mensagem encontrada para apagar.` }).catch(() => null);
                return;
            }
            // write log file to temp
            const fileName = `purge-log-${author.id}-${Date.now()}.txt`;
            const tmpDir = path.join(process.cwd(), 'tmp');
            try {
                if (!fs.existsSync(tmpDir))
                    fs.mkdirSync(tmpDir, { recursive: true });
            }
            catch { }
            const logPath = path.join(tmpDir, fileName);
            fs.writeFileSync(logPath, logLines.join('\n'), 'utf8');
            const attachment = new AttachmentBuilder(logPath, { name: fileName });
            // notify in channel (ephemeral) and log
            const resultEmbed = new EmbedBuilder()
                .setAuthor({ name: 'Sistema de Purge', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setDescription(`Foram apagadas **${totalDeleted}** mensagens de ${author}.`)
                .addFields({ name: 'Canal', value: `> ${channel} (\`${channel.id}\`)`, inline: false })
                .setColor('Green')
                .setFooter({ text: `• ${guild.name}` })
                .setTimestamp();
            // send to unified commands log
            await sendCommandLog(guild, { embeds: [resultEmbed] }).catch(() => null);
            // send to configured purge log channel (legacy key `purge1_<guildId>`)
            try {
                const logChannelId = await qdb.get(`purge1_${guild.id}`);
                if (logChannelId) {
                    const logChannel = guild.channels.cache.get(logChannelId);
                    if (logChannel && logChannel.isTextBased()) {
                        await safeSend(logChannel, { content: `📄 Log de **purge** de ${author} [
\`${author.tag}\`] (\`${author.id}\`) no canal <#${channel.id}>`, embeds: [], files: [attachment] }).catch(() => null);
                    }
                }
            }
            catch { }
            // reply ephemeral with result
            await interaction.editReply({ embeds: [resultEmbed] }).catch(() => null);
            // marcar cooldown por usuário somente após sucesso
            try {
                if (guild)
                    purgeCooldowns.set(`${guild.id}:${author.id}`, Date.now());
            }
            catch (_) { }
            // cleanup temp file after a short delay
            setTimeout(() => { try {
                fs.unlinkSync(logPath);
            }
            catch { } }, 5000);
        }
        catch (err) {
            console.error('❌ Erro ao tentar apagar as mensagens:', err);
            await interaction.editReply({ content: '❌ Ocorreu um erro ao tentar apagar suas mensagens.' }).catch(() => null);
        }
    }
});
