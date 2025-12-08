import { createCommand } from '#base';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ActionRowBuilder, ApplicationCommandType, EmbedBuilder, StringSelectMenuBuilder } from 'discord.js';
// @ts-ignore: moment has no types in this project; treat as any
import moment from 'moment';
const m = moment;
m.locale('pt-BR');
const FEATURE_PRETTY = {
    ANIMATED_BANNER: 'Banner animado',
    BANNER: 'Banner',
    COMMUNITY: 'Comunidade',
    VERIFIED: 'Servidor verificado',
    NEWS: 'Canais de anúncio',
    VANITY_URL: 'URL customizada',
    INVITE_SPLASH: 'Splash de convite',
    MEMBER_VERIFICATION_GATE_ENABLED: 'Gate de verificação',
    VIP_REGIONS: 'Regiões VIP',
    MORE_EMOJI: 'Mais emojis',
    DISCOVERABLE: 'Encontrável',
    FEATURABLE: 'Destacável',
    MONETIZATION_ENABLED: 'Monetização'
};
function formatDate(d) {
    if (!d)
        return 'Desconhecido';
    return `${m(d).format('LLL')} • ${m(d).startOf('day').fromNow()}`;
}
createCommand({
    name: 'serverinfo',
    description: 'Mostra informações sobre o servidor atual',
    type: ApplicationCommandType.ChatInput,
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const owner = await guild.fetchOwner().catch(() => ({ id: guild.ownerId }));
        const totalMembers = guild.memberCount;
        const botCount = guild.members.cache.filter(m => m.user.bot).size;
        const humanCount = totalMembers - botCount;
        // presence counts (best-effort using cache)
        const presCache = guild.members.cache.map(m => m.presence?.status).filter(Boolean);
        const online = presCache.filter(s => s === 'online').length;
        const idle = presCache.filter(s => s === 'idle').length;
        const dnd = presCache.filter(s => s === 'dnd').length;
        const offline = totalMembers - presCache.length;
        const roles = guild.roles.cache
            .filter(r => r.id !== guild.id)
            .sort((a, b) => b.position - a.position)
            .map(r => r.toString());
        const topRoles = roles.slice(0, 8).join(', ') || 'Nenhum';
        const emojisCount = guild.emojis.cache.size;
        const channels = guild.channels.cache;
        const voiceCount = [...channels.values()].filter((c) => c.type === 2).length;
        const textCount = [...channels.values()].filter((c) => c.type === 0).length;
        const categoryCount = [...channels.values()].filter((c) => c.type === 4).length;
        const totalChannels = guild.channels.cache.size;
        const boosts = guild.premiumSubscriptionCount || 0;
        const boostTier = guild.premiumTier || 0;
        const iconUrl = guild.iconURL({ forceStatic: false }) || undefined;
        const bannerUrl = guild.bannerURL?.({ size: 1024 }) || undefined;
        const base = new EmbedBuilder()
            .setColor('#00FFFF')
            .setAuthor({ name: guild.name, iconURL: iconUrl })
            .setThumbnail(iconUrl || null)
            .setImage(bannerUrl || null)
            .addFields({ name: 'Informações', value: `🆔 \`${guild.id}\` • 👑 ${owner?.user ? `<@${owner.user.id}>` : `<@${owner.id}>`}\n📅 ${m(guild.createdAt).format('LL')} • ${m(guild.createdAt).startOf('day').fromNow()}\n📥 Entradas: ${formatDate(guild.joinedAt)}`, inline: false }, { name: 'Membros', value: `👥 Totais: \`${totalMembers}\` • Pessoas: \`${humanCount}\` • Bots: \`${botCount}\`\n🟢 Online: \`${online}\` • 🟡 Idle: \`${idle}\` • ⛔ DND: \`${dnd}\` • ⚫ Offline (cache): \`${offline}\``, inline: false }, { name: 'Canais', value: `🔊 Voz: \`${voiceCount}\` • 📝 Texto: \`${textCount}\` • 📂 Categorias: \`${categoryCount}\` • 📁 Total: \`${totalChannels}\``, inline: false }, { name: 'Top Cargos', value: topRoles, inline: false }, { name: 'Emojis & Boosts', value: `😄 Emojis: \`${emojisCount}\` • <:cc_boost:1109296339105366116> Boosts: \`${boosts}\` • Tier: \`${boostTier}\``, inline: false })
            .setFooter({ text: `${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
        const menu = new StringSelectMenuBuilder()
            .setCustomId('serverinfo-menu')
            .setPlaceholder('Veja mais detalhes do servidor')
            .addOptions([
            { label: 'Resumo', value: 'overview' },
            { label: 'Contagens detalhadas', value: 'counts' },
            { label: 'Boosts & Nitro', value: 'boosts' },
            { label: 'Recursos & Segurança', value: 'features' }
        ]);
        const row = new ActionRowBuilder().addComponents(menu);
        const reply = await safeInteractionReply(interaction, { embeds: [base], components: [row], fetchReply: true, ephemeral: true });
        if (!reply) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar informações do servidor.', ephemeral: true });
            return;
        }
        // Ephemeral replies sometimes don't expose message collectors reliably.
        // Use a temporary global interactionCreate listener filtered by customId and user.
        const client = interaction.client;
        const handler = async (i) => {
            try {
                if (typeof i.isStringSelectMenu !== 'function' || !i.isStringSelectMenu())
                    return;
                if (i.customId !== 'serverinfo-menu')
                    return;
                if (i.user.id !== interaction.user.id)
                    return i.reply({ content: 'Apenas o autor pode usar isso.', ephemeral: true });
                // If we have a reply message id, ensure the component belongs to it (best-effort)
                if (reply?.id && i.message && i.message.id && i.message.id !== reply.id)
                    return;
                const value = i.values[0];
                if (value === 'overview') {
                    await i.update({ embeds: [base], components: [row] }).catch(() => { });
                    return;
                }
                if (value === 'counts') {
                    const e = new EmbedBuilder()
                        .setColor('#00FFFF')
                        .setTitle('Contagens do Servidor (detalhado)')
                        .addFields({ name: 'Membros Totais', value: `\`${totalMembers}\``, inline: true }, { name: 'Pessoas', value: `\`${humanCount}\``, inline: true }, { name: 'Bots', value: `\`${botCount}\``, inline: true }, { name: 'Canais de Texto', value: `\`${textCount}\``, inline: true }, { name: 'Canais de Voz', value: `\`${voiceCount}\``, inline: true }, { name: 'Categorias', value: `\`${categoryCount}\``, inline: true }, { name: 'Cargos Totais', value: `\`${guild.roles.cache.size - 1}\``, inline: true }, { name: 'Emojis', value: `\`${emojisCount}\``, inline: true });
                    await i.update({ embeds: [e], components: [row] }).catch(() => { });
                    return;
                }
                if (value === 'boosts') {
                    const tierStr = boostTier === 3 ? 'Nível 3' : boostTier === 2 ? 'Nível 2' : boostTier === 1 ? 'Nível 1' : 'Nenhum';
                    const e = new EmbedBuilder()
                        .setColor('#00FFFF')
                        .setTitle('Boosts & Nitro')
                        .addFields({ name: 'Boosts', value: `\`${boosts}\``, inline: true }, { name: 'Tier', value: `\`${tierStr}\``, inline: true }, { name: 'Propriedades', value: guild.features.map(f => FEATURE_PRETTY[f] || f).slice(0, 10).join(', ') || 'Nenhuma', inline: false })
                        .setThumbnail(iconUrl || null)
                        .setImage(bannerUrl || null);
                    await i.update({ embeds: [e], components: [row] }).catch(() => { });
                    return;
                }
                if (value === 'features') {
                    const verification = guild.verificationLevel; // 0..4
                    const verificationStr = ['Nenhum', 'Baixo', 'Médio', 'Alto', 'Máximo'][verification] || 'Desconhecido';
                    const nsfwLevel = guild.nsfwLevel || 0; // some shims
                    const nsfwStr = ['Default', 'Explicit', 'Safe', 'Age-Restricted'][nsfwLevel] || 'Desconhecido';
                    const features = (guild.features || []).map(f => FEATURE_PRETTY[f] || f).join('\n') || 'Nenhum';
                    const e = new EmbedBuilder()
                        .setColor('#00FFFF')
                        .setTitle('Recursos & Segurança')
                        .addFields({ name: 'Verificação', value: `\`${verificationStr}\``, inline: true }, { name: 'NSFW nível', value: `\`${nsfwStr}\``, inline: true }, { name: 'Recursos', value: features, inline: false });
                    await i.update({ embeds: [e], components: [row] }).catch(() => { });
                    return;
                }
            }
            catch (err) {
                // ignore handler errors
            }
        };
        client.on('interactionCreate', handler);
        // remove listener after timeout
        setTimeout(() => client.off('interactionCreate', handler), 60_000);
    }
});
