import { createCommand } from "#base";
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
import { safeInteractionReply } from '../../utils/discordSafe.js';
createCommand({
    name: "abracar",
    description: "Dar um abraço em alguém",
    type: ApplicationCommandType.ChatInput,
    options: [
        {
            name: "usuario",
            description: "Usuário para abraçar",
            type: 6, // USER
            required: true
        }
    ],
    async run(interaction) {
        const author = interaction.user;
        const guild = interaction.guild;
        const target = interaction.options.getUser("usuario");
        if (!guild) {
            await interaction.reply({ content: "Comando disponível apenas em servidores.", ephemeral: true });
            return;
        }
        if (!target) {
            await interaction.reply({ content: "Você deve informar um usuário.", ephemeral: true });
            return;
        }
        if (target.id === author.id) {
            await interaction.reply({ content: "Você não pode se abraçar sozinho(a).", ephemeral: true });
            return;
        }
        const list = [
            'https://cdn.discordapp.com/attachments/906309673131585639/906317674009731092/RgfGLNk.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906317682431901718/r9aU2xv.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906317693676838952/9Cw1RBX.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906317709443207188/fvn2vq2.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906318045524406332/wOmoeF8.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906318063702528081/GagDYsz.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906318075652112394/8TycqOq.gif'
        ];
        const list1 = [
            'https://cdn.discordapp.com/attachments/906309673131585639/906313203825401886/HkYPYhV.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313212398567474/ghpuZyQ.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313222649430086/ma3wNn3.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313234649350144/IgGumrf.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313547347292180/WVSwvm6.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313558458003466/iz1awkG.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313565055619102/8LKPbOf.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313588447256646/VbXL6k2.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313592851296276/zaIV3aY.gif'
        ];
        const rand = list[Math.floor(Math.random() * list.length)];
        const rand1 = list1[Math.floor(Math.random() * list1.length)];
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("abracar").setStyle(ButtonStyle.Secondary).setLabel("Retribuir").setEmoji("🤗"), new ButtonBuilder().setCustomId("cancel").setStyle(ButtonStyle.Secondary).setLabel("Cancelar").setEmoji("❌"));
        const embed = new EmbedBuilder()
            .setTitle("🤗 Abraçar ❤️")
            .setDescription(`🤗 ${author} deu um abraço em ${target}!`)
            .setImage(rand)
            .setTimestamp()
            .setColor(0xff0000)
            .setThumbnail(author.displayAvatarURL({ extension: "png" }))
            .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined });
        const msg = await safeInteractionReply(interaction, { embeds: [embed], components: [row], fetchReply: true });
        if (!msg) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar a mensagem do comando.', ephemeral: true });
            return;
        }
        const collector = msg.createMessageComponentCollector({ componentType: ComponentType.Button, time: 60_000, max: 1 });
        collector.on("collect", async (btn) => {
            if (btn.user.id !== target.id) {
                await btn.reply({ content: `Apenas ${target} pode reagir a este botão.`, ephemeral: true });
                return;
            }
            await btn.deferUpdate();
            if (btn.customId === "abracar") {
                const replyEmbed = new EmbedBuilder()
                    .setTitle("🤗 Abraçar ❤️")
                    .setDescription(`🤗 ${target} retribuiu o abraço de ${author}!`)
                    .setColor(0xff0000)
                    .setImage(rand1)
                    .setThumbnail(author.displayAvatarURL({ extension: "png" }))
                    .setFooter({ text: `• ${guild.name}`, iconURL: guild.iconURL({ extension: "png" }) || undefined });
                await msg.edit({ embeds: [replyEmbed], components: [] });
                return;
            }
            if (btn.customId === "cancel") {
                await msg.delete().catch(() => { });
                return;
            }
        });
        collector.on("end", async () => {
            try {
                row.components.forEach((c) => c.setDisabled(true));
                await msg.edit({ components: [row] }).catch(() => { });
            }
            catch { }
        });
        return;
    }
});
