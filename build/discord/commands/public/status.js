import { createCommand } from '#base';
import { ApplicationCommandType, EmbedBuilder, PermissionFlagsBits } from 'discord.js';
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
export default createCommand({
    name: 'status',
    description: 'Mostra o status e métricas do bot',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.Administrator],
    async run(interaction) {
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
        const embed = new EmbedBuilder()
            .setAuthor({ name: 'Status do Bot', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setColor(0x5865F2)
            .addFields({ name: 'Servidores', value: `> ${guildCount}`, inline: true }, { name: 'Usuários (aprox.)', value: `> ${memberCount}`, inline: true }, { name: 'Ping', value: `> ${ping} ms`, inline: true })
            .addFields({ name: 'Shards', value: `> ${shardId + 1}/${shardCount}`, inline: true }, { name: 'Uptime', value: `> ${uptime}`, inline: true }, { name: 'Memória', value: `> RSS ${rss}\n> Heap ${heapUsed}/${heapTotal}`, inline: false })
            .setTimestamp();
        await interaction.reply({ embeds: [embed], ephemeral: true });
    }
});
