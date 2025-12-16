import { createCommand } from '#base';
import { PermissionFlagsBits, ApplicationCommandType, ChannelType } from 'discord.js';
import { db as mongoDb, mongoEnabled, qdb } from '#database';
import { setAndCache } from '../../../database/guildCache.js';

export default createCommand({
    name: 'ticketlog',
    description: 'Definir canal de logs de tickets (transcripts)',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.Administrator],
    options: [
        { name: 'canal', description: 'Canal de texto para salvar transcripts', type: 7, required: false }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const channel = interaction.options.getChannel('canal');
        if (channel) {
            if (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement) {
                await interaction.reply({ content: 'Escolha um canal de texto válido.', ephemeral: true });
                return;
            }
            try {
                if (mongoEnabled && mongoDb && mongoDb.guilds) {
                    await mongoDb.guilds.updateOne({ id: guild.id }, { $set: { ticketsLogsChannel: channel.id } }, { upsert: true }).catch(() => null);
                }
            }
            catch (e) { }
            try {
                await setAndCache(`tickets_logs_${guild.id}`, channel.id);
            }
            catch (e) { }
            await interaction.reply({ content: `🧾 Canal de logs de tickets definido para ${channel}.`, ephemeral: true });
            return;
        }

        // Sem opção: mostrar valor atual
        let current = null;
        try {
            if (mongoEnabled && mongoDb && mongoDb.guilds) {
                const g = await mongoDb.guilds.findOne({ id: guild.id }).catch(() => null) || {};
                current = g.ticketsLogsChannel || null;
            }
        }
        catch (e) { current = null; }
        if (!current) {
            try {
                current = await qdb.get(`tickets_logs_${guild.id}`) || null;
            }
            catch (e) { }
        }
        if (current) {
            const ch = guild.channels.cache.get(current) || await guild.channels.fetch(current).catch(() => null);
            await interaction.reply({ content: `Canal atual de logs de tickets: ${ch ? `<#${ch.id}>` : `ID: ${current}`}`, ephemeral: true });
        }
        else {
            await interaction.reply({ content: 'Canal de logs de tickets não configurado.', ephemeral: true });
        }
    }
});
