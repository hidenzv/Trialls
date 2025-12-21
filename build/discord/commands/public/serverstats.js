import { createCommand } from '#base';
import { ApplicationCommandType, EmbedBuilder } from 'discord.js';
import { safeInteractionReply } from '../../utils/discordSafe.js';

createCommand({
    name: 'serverstats',
    description: 'Mostra estatísticas rápidas do servidor (membros/voz/presenças)',
    type: ApplicationCommandType.ChatInput,
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }

        const totalMembers = guild.memberCount || 0;
        const botCount = guild.members.cache.filter(m => m.user?.bot).size;
        const humanCount = Math.max(0, totalMembers - botCount);

        // Voz: membros atualmente conectados em qualquer canal de voz (via voiceStates cache)
        const voiceStates = guild.voiceStates.cache.filter(vs => !!vs.channelId);
        const inVoice = voiceStates.size;

        // Detalhes de mutes e deaf (melhor esforço via voiceStates)
        const totalMutedVoice = voiceStates.filter(vs => vs.serverMute || vs.selfMute).size;
        const notMutedInVoice = Math.max(0, inVoice - totalMutedVoice);
        const serverMutedVoice = voiceStates.filter(vs => vs.serverMute).size;
        const selfMutedVoice = voiceStates.filter(vs => vs.selfMute).size;
        const onlyServerMuted = voiceStates.filter(vs => vs.serverMute && !vs.selfMute).size;
        const onlySelfMuted = voiceStates.filter(vs => vs.selfMute && !vs.serverMute).size;

        const serverDeaf = voiceStates.filter(vs => vs.serverDeaf).size;
        const selfDeaf = voiceStates.filter(vs => vs.selfDeaf).size;
        const onlyServerDeaf = voiceStates.filter(vs => vs.serverDeaf && !vs.selfDeaf).size;
        const onlySelfDeaf = voiceStates.filter(vs => vs.selfDeaf && !vs.serverDeaf).size;

        // Mutes: mutes em voz (server/self), ensurdeamentos, timeouts e cargo 'mutado' (melhor esforço)
        const voiceServerMuted = guild.members.cache.filter(m => m.voice?.serverMute).size;
        const voiceSelfMuted = guild.members.cache.filter(m => m.voice?.selfMute).size;
        const voiceServerDeaf = guild.members.cache.filter(m => m.voice?.serverDeaf).size;
        const voiceSelfDeaf = guild.members.cache.filter(m => m.voice?.selfDeaf).size;
        const deafened = voiceServerDeaf + voiceSelfDeaf;
        const timedOut = guild.members.cache.filter(m => (m.communicationDisabledUntilTimestamp || 0) > Date.now()).size;
        let mutedRoleCount = 0;
        try {
            const mutedRole = guild.roles.cache.find(r => /^(muted|mutado|silenciado|silence|silenciado)$/i.test(r.name));
            if (mutedRole)
                mutedRoleCount = mutedRole.members.size;
        }
        catch (_) { }

        // Canais (tipos usados com valores numéricos para compatibilidade com o projeto)
        const channels = guild.channels.cache;
        const textCount = [...channels.values()].filter(c => c.type === 0).length;
        const voiceChannelCount = [...channels.values()].filter(c => c.type === 2).length;
        const categoryCount = [...channels.values()].filter(c => c.type === 4).length;
        const stageCount = [...channels.values()].filter(c => c.type === 13).length;
        const totalChannels = channels.size;

        // Cargos, emojis, stickers e boosts (dados disponíveis diretamente na API)
        const rolesCount = Math.max(0, guild.roles.cache.size - 1);
        const emojisCount = guild.emojis.cache.size;
        const stickersCount = guild.stickers?.cache?.size || 0;
        const boosts = guild.premiumSubscriptionCount || 0;
        const boostTier = guild.premiumTier || 0;

        // Dono e datas
        const owner = await guild.fetchOwner().catch(() => ({ id: guild.ownerId }));
        const createdAt = guild.createdAt ? guild.createdAt.toLocaleString('pt-BR') : 'Desconhecido';

        const embed = new EmbedBuilder()
                                        .setAuthor({
                            name: 'Estatísticas do Servidor',
                            iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp'
                        })
            .setColor('#57F287')
            .setDescription('Resumo rápido com métricas de atividade do servidor')
            .addFields({ name: 'Membros — Total', value: `> ${totalMembers}`, inline: false })
                .addFields({ name: 'Membros (pessoas / bots)', value: `👤 Pessoas: \`${humanCount}\` 🤖 Bots: \`${botCount}\``, inline: true }, { name: 'Em chamada (voz)', value: `<:comsom:1452161372702900370> \`${inVoice}\` membros conectados`, inline: true })
                .addFields({ name: 'Voz — Mutados (apenas canal)', value: `<:comsom:1452161372702900370> No canal: \`${inVoice}\` • <:naosilenciado:1452161404315369502> Não mutados: \`${notMutedInVoice}\` • <:silenciado:1452161468811182110> Mutados totais: \`${totalMutedVoice}\`\n<:silenciado:1452161468811182110> Mutado pelo servidor: \`${serverMutedVoice}\` • <:semsom:1452161448158564352> Mutado pelo usuário (self): \`${selfMutedVoice}\`\nApenas serverMute (mic): \`${onlyServerMuted}\` • Apenas selfMute: \`${onlySelfMuted}\``, inline: false })
                .addFields({ name: 'Voz — Ensurdeados (apenas canal)', value: `<:semsom:1452161448158564352> Ensurdeados totais: \`${serverDeaf + selfDeaf}\` • <:silenciado:1452161468811182110> Ensurdeado pelo servidor: \`${serverDeaf}\` • <:naosilenciado:1452161404315369502> Ensurdeado pelo usuário: \`${selfDeaf}\`\nApenas serverDeaf: \`${onlyServerDeaf}\` • Apenas selfDeaf: \`${onlySelfDeaf}\``, inline: false })
            .setFooter({ text: `${guild.name} • ID ${guild.id}` })
            .setTimestamp();

        await safeInteractionReply(interaction, { embeds: [embed], ephemeral: true });
    }
});
