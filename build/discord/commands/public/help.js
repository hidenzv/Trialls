import { createCommand } from '#base';
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ApplicationCommandType, EmbedBuilder, ButtonBuilder, ButtonStyle, ActionRowBuilder, ComponentType, PermissionFlagsBits } from 'discord.js';
const categories = [
    {
        name: 'Moderação',
        description: 'Comandos para gerenciar o servidor',
        commands: [
            { name: 'ban', description: 'Bane um usuário' },
            { name: 'kick', description: 'Expulsa um usuário' },
            { name: 'mute', description: 'Silencia um usuário' },
            { name: 'unmute', description: 'Remove o mute de um usuário' },
            { name: 'lock', description: 'Tranca um canal' },
            { name: 'clear', description: 'Limpa mensagens de um canal' },
            { name: 'addcargo', description: 'Adiciona cargo a um membro' },
            { name: 'removecargo', description: 'Remove cargo de um membro' },
            { name: 'nuke', description: 'Exclui o canal atual e recria um novo com as mesmas configurações' },
            { name: 'purge', description: 'Apaga rapidamente suas mensagens no canal vigente' }
        ]
    },
    {
        name: 'Diversão',
        description: 'Comandos para interações divertidas',
        commands: [
            { name: 'beijar', description: 'Beija outro usuário' },
            { name: 'abracar', description: 'Abraça outro usuário' },
            { name: 'casar', description: 'Casa com outro usuário' },
            { name: 'divorciar', description: 'Divorcia-se de alguém' },
            { name: 'casamento', description: 'Ver com quem esta casado' },
            { name: 'sorteio', description: 'Cria um sorteio' }
        ]
    },
    {
        name: 'Utilidade',
        description: 'Comandos úteis para o dia a dia',
        commands: [
            { name: 'userinfo', description: 'Exibe informações de um usuário' },
            { name: 'serverinfo', description: 'Exibe informações do servidor' },
            { name: 'avatar', description: 'Mostra o avatar de um usuário' },
            { name: 'banner', description: 'Mostra o banner de um usuário' },
            { name: 'mensagens', description: 'Mostra a contagem de mensagens de um usuário' },
            { name: 'invites', description: 'Mostra a contagem de convites de um usuário' },
            { name: 'serverstats', description: 'Mostra estatísticas rápidas do servidor (membros/voz/presenças)' }
        ]
    },
    {
        name: 'Configuração',
        description: 'Comandos para configurar o servidor',
        commands: [
            { name: 'logs', description: 'Define sistema automático de logs' },
            { name: 'defesa', description: 'Define sistema automático de defesa' },
            { name: 'autorole', description: 'Define sistema automático de cargo' },
            { name: 'tickets', description: 'Define sistema automático de tickets' },
            { name: 'embed', description: 'Define embeds personalizadas' },
        ]
    }
];
export default createCommand({
    name: 'help',
    description: 'Exibe ajuda com os comandos do bot',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.SendMessages],
    async run(interaction) {
        let page = 0;
        const buildEmbed = (index) => {
            const cat = categories[index];
            const embed = new EmbedBuilder()
                .setTitle(`📖 Ajuda: ${cat.name}`)
                .setDescription(cat.description)
                .setColor('Blurple')
                .setFooter({ text: `Página ${index + 1} de ${categories.length}` });
            for (const cmd of cat.commands) {
                embed.addFields({ name: `/${cmd.name}`, value: cmd.description,  ephemeral: true });
            }
            return embed;
        };
        const btnPrev = new ButtonBuilder()
            .setCustomId('help_prev')
            .setLabel('⬅️')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(page === 0);
        const btnNext = new ButtonBuilder()
            .setCustomId('help_next')
            .setLabel('➡️')
            .setStyle(ButtonStyle.Secondary)
            .setDisabled(page === categories.length - 1);
        const row = new ActionRowBuilder().addComponents(btnPrev, btnNext);
        const msg = await safeInteractionReply(interaction, {
            embeds: [buildEmbed(page)],
            components: [row],
             ephemeral: true 
        });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar a ajuda.', ephemeral: true });
            return;
        }
        const collector = msg.createMessageComponentCollector({
            componentType: ComponentType.Button,
            time: 5 * 60 * 1000,
            filter: (i) => i.user.id === interaction.user.id
        });
        collector.on('collect', async (i) => {
            if (i.customId === 'help_prev' && page > 0)
                page--;
            if (i.customId === 'help_next' && page < categories.length - 1)
                page++;
            await i.deferUpdate();
            btnPrev.setDisabled(page === 0);
            btnNext.setDisabled(page === categories.length - 1);
            await msg.edit({
                embeds: [buildEmbed(page)],
                components: [new ActionRowBuilder().addComponents(btnPrev, btnNext)], ephemeral: true 
            });
        });
        collector.on('end', () => {
            msg.edit({ components: [] }).catch(() => null);
        });
    }
});
