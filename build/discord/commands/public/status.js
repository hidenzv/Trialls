import { createCommand } from '#base';
import { ApplicationCommandType, EmbedBuilder, PermissionFlagsBits, ActionRowBuilder, ButtonBuilder, ButtonStyle, ComponentType } from 'discord.js';
function fmtBytes(bytes) {
    const units = ['B', 'KB', 'MB', 'GB'];
    let i = 0;
    let v = bytes;
    while (v >= 1024 && i < units.length - 1) {
        v /= 1024;
        i++;
    }
    return `${v.toFixed(1)} ${units[i]}`;
}
function fmtDuration(ms) {
    const s = Math.floor(ms / 1000);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const parts = [];
    if (d)
        parts.push(`${d}d`);
    if (h)
        parts.push(`${h}h`);
    if (m)
        parts.push(`${m}m`);
    parts.push(`${sec}s`);
    return parts.join(' ');
}
const OWNER_ID = '405083054512668672';

export default createCommand({
    name: 'status',
    description: 'Mostra o status e métricas do bot',
    type: ApplicationCommandType.ChatInput,
    async run(interaction) {
        if (interaction.user.id !== OWNER_ID) {
            return interaction.reply({ content: 'Apenas o dono do bot pode usar este comando.', ephemeral: true });
        }

        const client = interaction.client;
        const guilds = client.guilds.cache;
        const guildCount = guilds.size;
        // Total de membros gerenciados (aproximação via cache)
        let memberCount = 0;
        for (const g of guilds.values()) {
            memberCount += g.memberCount ?? 0;
        }
        // Shards
        const shardId = client.shard?.ids?.[0] ?? 0;
        const shardCount = client.shard?.count ?? 1;
        // Latência e uptime
        const ping = Math.max(0, client.ws.ping);
        const uptime = fmtDuration(client.uptime ?? 0);
        // Uso de memória
        const mem = process.memoryUsage();
        const rss = fmtBytes(mem.rss);
        const heapUsed = fmtBytes(mem.heapUsed);
        const heapTotal = fmtBytes(mem.heapTotal);

        // Lista de servidores (nome + id) organizada em páginas de 10
        const guildLines = [...guilds.values()].map(g => `${g.name} — \`${g.id}\``);
        const pageSize = 10;
        const pages = [];
        for (let i = 0; i < guildLines.length; i += pageSize) {
            pages.push(guildLines.slice(i, i + pageSize).join('\n'));
        }
        if (pages.length === 0) pages.push('Nenhum servidor encontrado');

        const makeEmbed = (pageIndex = 0) => {
            const listText = pages[pageIndex] || 'Nenhum servidor encontrado';
            return new EmbedBuilder()
                .setAuthor({ name: 'Status do Bot', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setColor(0x5865F2)
                .addFields(
                    { name: 'Servidores', value: `> ${guildCount}`, inline: true },
                    { name: 'Usuários (aprox.)', value: `> ${memberCount}`, inline: true },
                    { name: 'Ping', value: `> ${ping} ms`, inline: true }
                )
                .addFields(
                    { name: 'Shards', value: `> ${shardId + 1}/${shardCount}`, inline: true },
                    { name: 'Uptime', value: `> ${uptime}`, inline: true },
                    { name: 'Memória', value: `> RSS ${rss}\n> Heap ${heapUsed}/${heapTotal}`, inline: false }
                )
                .addFields({ name: `Lista de Servidores — Página ${pageIndex + 1}/${pages.length}`, value: listText, inline: false })
                .setTimestamp();
        };

        const makeComponents = (pageIndex = 0) => {
            const prev = new ButtonBuilder()
                .setCustomId(`status_prev_${interaction.id}`)
                .setLabel('◀️ Anterior')
                .setStyle(ButtonStyle.Primary)
                .setDisabled(pageIndex === 0);
            const next = new ButtonBuilder()
                .setCustomId(`status_next_${interaction.id}`)
                .setLabel('Próxima ▶️')
                .setStyle(ButtonStyle.Primary)
                .setDisabled(pageIndex === pages.length - 1);
            return [new ActionRowBuilder().addComponents(prev, next)];
        };

        // Envia a primeira página
        const initialPage = 0;
        const reply = await interaction.reply({ embeds: [makeEmbed(initialPage)], components: pages.length > 1 ? makeComponents(initialPage) : [], ephemeral: true, fetchReply: true });

        if (pages.length <= 1) return;

        const collector = reply.createMessageComponentCollector({ componentType: ComponentType.Button, time: 120000 });
        let current = initialPage;
        collector.on('collect', async (btnInt) => {
            if (btnInt.user.id !== OWNER_ID) {
                return btnInt.reply({ content: 'Apenas o dono do bot pode usar os controles.', ephemeral: true });
            }
            if (btnInt.customId === `status_prev_${interaction.id}`) {
                current = Math.max(0, current - 1);
            } else if (btnInt.customId === `status_next_${interaction.id}`) {
                current = Math.min(pages.length - 1, current + 1);
            }
            await btnInt.update({ embeds: [makeEmbed(current)], components: makeComponents(current) });
        });

        collector.on('end', async () => {
            try {
                const disabledRow = makeComponents(current).map(row => {
                    row.components.forEach(c => c.setDisabled(true));
                    return row;
                });
                await reply.edit({ components: disabledRow });
            } catch (err) {
                // ignore
            }
        });
    }
});
