import { createCommand } from '#base';
import { ApplicationCommandType, EmbedBuilder, PermissionFlagsBits } from 'discord.js';
import { safeInteractionReply } from '../../utils/discordSafe.js';
createCommand({
    name: 'mensagens',
    description: 'Contagem de mensagens de um usuário (hoje, semana, mês, total — varredura limitada).',
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: 'usuario', description: 'Contar mensagens de um usuário', type: 1, options: [{ name: 'usuario', description: 'Usuário (mencione ou id)', type: 6, required: false }] },
        { name: 'rank', description: 'Ver ranking de mensagens do servidor', type: 1, options: [{ name: 'limit', description: 'Quantos usuários mostrar (máx 25)', type: 4, required: false }] }
    ],
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild)
            return await safeInteractionReply(interaction, { content: 'Comando disponível apenas em servidores.', ephemeral: true });
        // o usuário alvo será lido dentro do subcomando 'usuario' abaixo
        // limites para evitar varreduras infinitas — usamos um limite global durante a varredura do servidor
        const MAX_MESSAGES_TOTAL = 20000; // máximo de mensagens buscadas no total (ajustável)
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        // semana começa na segunda-feira
        const dow = startOfToday.getDay(); // 0 (domingo) .. 6 (sábado)
        const mondayOffset = (dow + 6) % 7; // 0..6 where 0=segunda
        const startOfWeek = new Date(startOfToday);
        startOfWeek.setDate(startOfWeek.getDate() - mondayOffset);
        const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
        let total = 0;
        let month = 0;
        let week = 0;
        let todayCount = 0;
        // coleta canais textuais que o bot pode ler
        const botMember = guild.members.me;
        if (!botMember)
            return await safeInteractionReply(interaction, { content: 'Erro interno: informação do bot indisponível.', ephemeral: true });
        const channels = guild.channels.cache.filter((c) => c && typeof c.isTextBased === 'function' && c.isTextBased());
        // detectar subcomando 'rank'
        let subcommand = null;
        try {
            subcommand = interaction.options.getSubcommand();
        }
        catch (e) {
            subcommand = null;
        }
        if (subcommand === 'rank') {
            const limitReq = interaction.options.getInteger('limit');
            const limit = Math.min(Math.max(limitReq || 10, 1), 25);
            await safeInteractionReply(interaction, { content: `⏳ Calculando ranking de mensagens (varredura limitada — pode demorar)...`, ephemeral: true });
            const counts = new Map();
            let messagesFetchedTotal = 0;
            for (const ch of channels.values()) {
                const channel = ch;
                try {
                    if (!channel.viewable)
                        continue;
                    const perms = channel.permissionsFor(botMember);
                    if (!perms || !perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]))
                        continue;
                    let before = undefined;
                    while (true) {
                        const msgs = await channel.messages.fetch({ limit: 100, before });
                        if (!msgs || msgs.size === 0)
                            break;
                        for (const m of msgs.values()) {
                            if (!m.author)
                                continue;
                            // opcional: ignorar bots
                            if (m.author.bot)
                                continue;
                            const prev = counts.get(m.author.id) || 0;
                            counts.set(m.author.id, prev + 1);
                            messagesFetchedTotal++;
                        }
                        const last = msgs.last();
                        if (!last)
                            break;
                        before = last.id;
                        if (messagesFetchedTotal >= MAX_MESSAGES_TOTAL)
                            break;
                    }
                }
                catch (err) {
                    // eslint-disable-next-line no-console
                    //console.error(`mensagens rank: falha ao processar canal ${channel?.id}:`, err);
                    continue;
                }
                if (messagesFetchedTotal >= MAX_MESSAGES_TOTAL)
                    break;
            }
            // montar top
            const sorted = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]).slice(0, limit);
            const lines = [];
            for (let i = 0; i < sorted.length; i++) {
                const [id, cnt] = sorted[i];
                const member = await guild.members.fetch(id).catch(() => null);
                const name = member ? `${member.user.tag}` : `<@${id}>`;
                lines.push(`${i + 1}. **${name}** — ${cnt} mensagens`);
            }
            const embedRank = new EmbedBuilder()
                .setAuthor({ name: 'Sistema de mensagens', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
                .setTitle(`Top ${sorted.length} — mensagens no servidor`)
                .setColor('Blurple')
                .setDescription(lines.length ? lines.join('\n') : 'Nenhuma mensagem encontrada.')
                .setFooter({ text: `Varredura limitada a ${MAX_MESSAGES_TOTAL} mensagens no total.`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
            await safeInteractionReply(interaction, { embeds: [embedRank], ephemeral: true });
            return;
        }
        // subcomando padrão: 'usuario' — obter alvo
        const target = interaction.options.getMember('usuario') || interaction.member;
        const user = target.user;
        await safeInteractionReply(interaction, { content: `⏳ Calculando contagem de mensagens de **<@${user.id}>** — isso pode levar alguns segundos...`, ephemeral: true });
        let messagesFetchedTotal = 0;
        for (const ch of channels.values()) {
            const channel = ch;
            try {
                // verificar permissões do bot no canal
                if (!channel.viewable)
                    continue;
                const perms = channel.permissionsFor(botMember);
                if (!perms || !perms.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.ReadMessageHistory]))
                    continue;
                let before = undefined;
                let fetched = 0;
                while (true) {
                    const msgs = await channel.messages.fetch({ limit: 100, before });
                    if (!msgs || msgs.size === 0)
                        break;
                    for (const m of msgs.values()) {
                        if (!m.author)
                            continue;
                        if (m.author.id !== user.id)
                            continue;
                        total++;
                        const created = m.createdAt;
                        if (created >= startOfMonth)
                            month++;
                        if (created >= startOfWeek)
                            week++;
                        if (created >= startOfToday)
                            todayCount++;
                    }
                    fetched += msgs.size;
                    messagesFetchedTotal += msgs.size;
                    const last = msgs.last();
                    if (!last)
                        break;
                    before = last.id;
                    // parar se já passamos do início do mês (otimização) ou atingimos limite global
                    if (last.createdAt < startOfMonth)
                        break;
                    if (messagesFetchedTotal >= MAX_MESSAGES_TOTAL)
                        break;
                }
            }
            catch (err) {
                // falha silenciosa por permissões ou canais especiais — log para debug
                // eslint-disable-next-line no-console
                console.error(`mensagens: falha ao processar canal ${channel?.id}:`, err);
                continue;
            }
            if (messagesFetchedTotal >= MAX_MESSAGES_TOTAL)
                break;
        }
        const embed = new EmbedBuilder()
            .setAuthor({ name: 'Sistema de mensagens', iconURL: 'https://cdn.discordapp.com/attachments/906309673131585639/1056405174429700096/912742552539656214.webp' })
            .setColor('Blurple')
            .setThumbnail(user.displayAvatarURL())
            .setDescription(`• Mensagens enviadas em **${guild.name}** por **<@${user.id}>**`)
            .setFooter({ text: `Utilize \/mensagens rank para ver o top.`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
        embed.addFields({ name: '\u200B', value: `• Hoje: ${todayCount}\n• Esta semana: ${week}\n• Este mês: ${month}\n• Total: ${total}`, inline: false });
        await safeInteractionReply(interaction, { embeds: [embed], ephemeral: true });
        return;
    }
});
