import { createCommand } from '#base';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, PermissionFlagsBits, ButtonStyle, ComponentType, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle } from 'discord.js';
import axios from 'axios';
import ms from 'ms';
import { safeSend } from '../../utils/discordSafe.js';
export default createCommand({
    name: 'sorteio',
    description: 'Criar um sorteio',
    type: ApplicationCommandType.ChatInput,
    defaultMemberPermissions: [PermissionFlagsBits.Administrator],
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild) {
            try {
                await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            }
            catch { }
            return;
        }
        const modal = new ModalBuilder()
            .setCustomId('modal_sorteio')
            .setTitle('Criar sorteio');
        const tempoInput = new TextInputBuilder()
            .setCustomId('duracao')
            .setLabel('Duração (ex: 10m, 1h, 1d)')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('10m, 1h, 1d...')
            .setRequired(true);
        const premioInput = new TextInputBuilder()
            .setCustomId('premio')
            .setLabel('Prêmio do sorteio')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Vale Nitro, VIP, etc...')
            .setRequired(true);
        const canalInput = new TextInputBuilder()
            .setCustomId('canal')
            .setLabel('ID do canal onde enviar o sorteio')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('Ex: 123456789012345678')
            .setRequired(true);
        const requisitosInput = new TextInputBuilder()
            .setCustomId('requisitos')
            .setLabel('Requisitos (opcional)')
            .setStyle(TextInputStyle.Paragraph)
            .setPlaceholder('Ex: ser membro por 7 dias, ter cargo X, etc...')
            .setRequired(false);
        modal.addComponents(new ActionRowBuilder().addComponents(tempoInput), new ActionRowBuilder().addComponents(premioInput), new ActionRowBuilder().addComponents(canalInput), new ActionRowBuilder().addComponents(requisitosInput));
        await interaction.showModal(modal);
        const modalSubmit = await interaction.awaitModalSubmit({ time: 120000, filter: (i) => i.customId === 'modal_sorteio' });
        const tempo = modalSubmit.fields.getTextInputValue('duracao');
        const premio = modalSubmit.fields.getTextInputValue('premio');
        const canalId = modalSubmit.fields.getTextInputValue('canal');
        const requisitos = modalSubmit.fields.getTextInputValue('requisitos') || 'Nenhum';
        const duracaoMs = ms(tempo);
        if (!duracaoMs || duracaoMs < 5000) {
            try {
                await modalSubmit.reply({ content: '⛔ Duração inválida! Use: `10m`, `1h`, `1d`...', ephemeral: true });
            }
            catch { }
            return;
        }
        const canal = await interaction.guild.channels.fetch(canalId).catch(() => null);
        if (!canal || !canal.isTextBased()) {
            try {
                await modalSubmit.reply({ content: '⛔ Canal inválido.', ephemeral: true });
            }
            catch { }
            return;
        }
        try {
            await modalSubmit.reply({ content: `Sorteio criado em <#${canal.id}>!`, ephemeral: true });
        }
        catch { }
        const entradas = [];
        const inscritos = new Set();
        const embed = new EmbedBuilder()
            .setTitle('🎉 Novo Sorteio!')
            .setDescription(`🎁 **Prêmio:** ${premio}\n⏳ **Duração:** ${tempo}\n📋 **Requisitos:** ${requisitos}\n\n👥 **Participantes: 0**`)
            .setColor(0x2ecc71);
        const btnEntrar = new ButtonBuilder().setCustomId('enter_sorteio').setLabel('🎉 Participar').setStyle(ButtonStyle.Success);
        const btnReroll = new ButtonBuilder().setCustomId('reroll_sorteio').setLabel('🔄 Reroll').setStyle(ButtonStyle.Secondary).setDisabled(true);
        const row = new ActionRowBuilder().addComponents(btnEntrar, btnReroll);
        const sorteioMsg = await safeSend(canal, { embeds: [embed], components: [row] });
        let winnerMsg = null;
        if (!sorteioMsg) {
            try {
                await modalSubmit.followUp({ content: 'Falha ao enviar mensagem do sorteio (permissões/limite).', ephemeral: true });
            }
            catch { }
            return;
        }
        const collector = sorteioMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: duracaoMs });
        collector.on('collect', async (btn) => {
            if (btn.customId === 'enter_sorteio') {
                if (inscritos.has(btn.user.id)) {
                    await btn.reply({ content: 'Você já está inscrito no sorteio.', ephemeral: true });
                    return;
                }
                try {
                    await btn.deferReply({ ephemeral: true });
                }
                catch { }
                let premiumType = 0;
                try {
                    const res = await axios.get(`https://discord.com/api/users/${btn.user.id}`, { headers: { Authorization: `Bot ${interaction.client.token}` } });
                    premiumType = res.data.premium_type ?? 0;
                }
                catch {
                    premiumType = 0;
                }
                const entradasAdicionar = premiumType > 0 ? 2 : 1;
                for (let i = 0; i < entradasAdicionar; i++)
                    entradas.push(btn.user.id);
                inscritos.add(btn.user.id);
                const uniqueCount = new Set(entradas).size;
                const entradasCount = entradas.length;
                const updateEmbed = EmbedBuilder.from(embed).setDescription(`🎁 **Prêmio:** ${premio}\n⏳ **Duração:** ${tempo}\n\n👥 **Participantes:** ${uniqueCount} | 🎟️ Entradas: ${entradasCount}`);
                await sorteioMsg.edit({ embeds: [updateEmbed], components: [row] });
                try {
                    await btn.editReply({ content: `🎟️ Você entrou no sorteio! (${entradasAdicionar} entrada(s))` });
                }
                catch { }
            }
        });
        collector.on('end', async () => {
            btnEntrar.setDisabled(true);
            btnReroll.setDisabled(false);
            const finalEmbed = EmbedBuilder.from(embed).setTitle('🏁 Sorteio encerrado!');
            await sorteioMsg.edit({ embeds: [finalEmbed], components: [row] });
            if (entradas.length === 0) {
                await safeSend(canal, '❌ Ninguém participou do sorteio.');
                return;
            }
            const lista = entradas;
            const vencedor = lista[Math.floor(Math.random() * lista.length)];
            const announced = await safeSend(canal, `🏆 **Vencedor:** <@${vencedor}> 🎉\n🎁 Prêmio: **${premio}**\n📋 Requisitos: ${requisitos}`);
            winnerMsg = announced;
            const rerollCollector = sorteioMsg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 24 * 60 * 60 * 1000 });
            rerollCollector.on('collect', async (btn) => {
                if (btn.customId !== 'reroll_sorteio')
                    return;
                if (!btn.memberPermissions?.has('Administrator')) {
                    try {
                        await btn.reply({ content: '⛔ Apenas administradores podem fazer reroll.', ephemeral: true });
                    }
                    catch { }
                    return;
                }
                if (entradas.length < 1) {
                    try {
                        await btn.reply({ content: '⛔ Não há participantes.', ephemeral: true });
                    }
                    catch { }
                    return;
                }
                const listaR = entradas;
                const novoVencedor = listaR[Math.floor(Math.random() * listaR.length)];
                try {
                    await btn.deferUpdate();
                }
                catch { }
                try {
                    if (winnerMsg && typeof winnerMsg.edit === 'function') {
                        await winnerMsg.edit({ content: `🏆 **Vencedor:** <@${novoVencedor}> 🎉\n🎁 Prêmio: **${premio}**\n📋 Requisitos: ${requisitos}` });
                    }
                    else {
                        await safeSend(canal, `🔄 Novo vencedor: <@${novoVencedor}> 🎉\n🎁 Prêmio: **${premio}**\n📋 Requisitos: ${requisitos}`);
                    }
                }
                catch {
                    try {
                        await safeSend(canal, `🔄 Novo vencedor: <@${novoVencedor}> 🎉\n🎁 Prêmio: **${premio}**\n📋 Requisitos: ${requisitos}`);
                    }
                    catch { }
                }
            });
        });
        return;
    }
});
