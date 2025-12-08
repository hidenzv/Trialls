import { createCommand } from "#base";
import { safeInteractionReply } from '../../utils/discordSafe.js';
import { ActionRowBuilder, ApplicationCommandType, ButtonBuilder, ButtonStyle, ComponentType, EmbedBuilder } from "discord.js";
createCommand({
    name: "beijar",
    description: "Dar um beijo em alguém",
    type: ApplicationCommandType.ChatInput,
    options: [
        { name: "usuario", description: "Usuário para beijar", type: 6, required: true }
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
            await interaction.reply({ content: "Você não pode se beijar sozinho(a).", ephemeral: true });
            return;
        }
        const list = [
            'https://cdn.discordapp.com/attachments/906309673131585639/906313198012104714/lYQt9rx.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313207302463570/w1TU5mR.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313217876307998/1W7pUeG.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313234649350144/IgGumrf.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313239485374464/Id6jHoz.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313246305304576/DK1Dmha.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313552086843402/2v0bLx1.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313576694808646/yI7T5J8.gif',
            'https://cdn.discordapp.com/attachments/906309673131585639/906313580612292639/CI0oF3c.gif',
            'https://cdn.discordapp.com/attachments/1109299610582798416/1362857127164772623/XJis.gif?ex=6803eb1b&is=6802999b&hm=b137c1adda99de63ef94645095baaeba383496b9561d19d9e8933c31bddba82a&',
            "https://cdn.discordapp.com/attachments/1109299610582798416/1362866318063173854/50Ne.gif?ex=6803f3ab&is=6802a22b&hm=c7e1c23f1dd091e0e26b9b13ee132b0c84acbc6a36911518d6b752bd3c8793e3&",
            "https://cdn.discordapp.com/attachments/1109299610582798416/1362866574478020750/aniyuki-anime-gif-kiss-24.gif?ex=6803f3e8&is=6802a268&hm=465284ccf51801618b1c30e6dd6582b62d296d782560c20d2c832810a006183b&",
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
            'https://cdn.discordapp.com/attachments/906309673131585639/906313592851296276/zaIV3aY.gif',
            'https://cdn.discordapp.com/attachments/1109299610582798416/1362857008105128058/FQdI.gif?ex=6803eaff&is=6802997f&hm=b3026d0f5665fed6d39386651591965d2fd6a97e0862b1cc41ccb4122b7a65c2&',
            'https://cdn.discordapp.com/attachments/1109299610582798416/1362865842748129400/Kuzu-no-honkai-GIF1.webp?ex=6803f339&is=6802a1b9&hm=786142e29cc131fc431e60736a4de67f40516697b2e9c85219d94fdb8df73988&',
            'https://cdn.discordapp.com/attachments/1109299610582798416/1362866665942945903/OICq.gif?ex=6803f3fd&is=6802a27d&hm=30ea1abb8a08395843182898f27382819808f79ab4d6c2cc459ad02c3891c570&',
        ];
        const rand = list[Math.floor(Math.random() * list.length)];
        const rand1 = list1[Math.floor(Math.random() * list1.length)];
        const row = new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId("beijar").setStyle(ButtonStyle.Secondary).setLabel("Retribuir").setEmoji("👨‍❤️‍💋‍👨"), new ButtonBuilder().setCustomId("cancel").setStyle(ButtonStyle.Secondary).setLabel("Cancelar").setEmoji("❌"));
        const embed = new EmbedBuilder()
            .setTitle("👨‍❤️‍💋‍👨 Beijou ❤️")
            .setDescription(`👨‍❤️‍💋‍👨 ${author} deu um beijo em ${target}!`)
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
            if (btn.customId === "beijar") {
                const replyEmbed = new EmbedBuilder()
                    .setTitle("👨‍❤️‍💋‍👨 Beijou ❤️")
                    .setDescription(`👨‍❤️‍💋‍👨 ${target} retribuiu o beijo de ${author}!`)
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
