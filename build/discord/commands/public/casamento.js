import { createCommand } from "#base";
import { ApplicationCommandType, EmbedBuilder } from "discord.js";
// @ts-ignore
import moment from 'moment';
import { getQuickDB } from '#database/quickAdapter.js';
const db = getQuickDB();
createCommand({
    name: "casamento",
    description: "Mostrar status de casamento de um usuário",
    type: ApplicationCommandType.ChatInput,
    options: [{ name: "usuario", description: "Usuário para ver o casamento", type: 6, required: false }],
    async run(interaction) {
        const user = interaction.options.getUser("usuario") ?? interaction.user;
        const guildId = interaction.guildId;
        // Per-guild keys with legacy migration fallback
        const keyPartner = `casou_2_${guildId}:${user.id}`;
        const keyTime = `tempo_1_${guildId}:${user.id}`;
        const keyEpoch = `tempo_1_epoch_${guildId}:${user.id}`;
        let parceiroId = await db.get(keyPartner);
        let tempo = await db.get(keyTime);
        if (!parceiroId) {
            const legacy = await db.get("casou_2" + user.id);
            if (legacy) {
                await db.set(keyPartner, legacy);
                parceiroId = legacy;
            }
        }
        if (!tempo) {
            const legacyT = await db.get("tempo_1" + user.id);
            if (legacyT) {
                await db.set(keyTime, legacyT);
                tempo = legacyT;
            }
        }
        const parceiro = parceiroId ? `<@${parceiroId}>` : "**ninguém**";
        const tempoTexto = tempo ?? "||**Sem tempo de casado**||";
        // Extrai epoch do marcador <t:epoch:R> para mostrar a data absoluta também
        let absoluto = '';
        let epochSec = await db.get(keyEpoch);
        if (!epochSec) {
            const m = typeof tempo === 'string' ? tempo.match(/<t:(\d+):R>/) : null;
            if (m && m[1])
                epochSec = Number(m[1]);
        }
        if (epochSec)
            absoluto = `\`${moment(epochSec * 1000).format('LLL')}\``;
        const embed = new EmbedBuilder()
            .setAuthor({ name: `Casamentos`, iconURL: `https://cdn.discordapp.com/attachments/906309673131585639/1050242323289755678/5717D698-B921-4655-B348-25E65F5BCBC6.png` })
            .setDescription(`O usuário ${user} está casado(a) com ${parceiro}\nEstão casados ${tempoTexto}${absoluto ? ` (desde ${absoluto})` : ''}`)
            .setColor("#fc99e1")
            .setTimestamp()
            .setFooter({ text: `• ${interaction.guild?.name}`, iconURL: interaction.guild?.iconURL({ extension: "png" }) || undefined });
        await interaction.reply({ embeds: [embed] });
    }
});
