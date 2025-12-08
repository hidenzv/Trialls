import { createCommand } from '#base';
import { ActionRowBuilder, ApplicationCommandType, ComponentType, EmbedBuilder, StringSelectMenuBuilder } from 'discord.js';
import { safeInteractionReply } from '../../utils/discordSafe.js';
// @ts-ignore: moment has no types in this project; treat as any
import moment from 'moment';
const m = moment;
m.locale('pt-BR');
createCommand({
    name: 'userinfo',
    description: 'Mostrar informações de um usuário',
    type: ApplicationCommandType.ChatInput,
    options: [{ name: 'usuario', description: 'Usuário (mencione ou id)', type: 6, required: false }],
    async run(interaction) {
        const guild = interaction.guild;
        if (!guild) {
            await interaction.reply({ content: 'Comando disponível apenas em servidores.', ephemeral: true });
            return;
        }
        const author = interaction.user;
        // Resolve target member: option -> fetch -> invoker
        let target = null;
        const opt = interaction.options.get('usuario');
        if (opt && opt.member) {
            target = opt.member;
        }
        else if (opt && opt.user) {
            try {
                target = await guild.members.fetch(opt.user.id).catch(() => null);
            }
            catch (_) {
                target = null;
            }
        }
        if (!target)
            target = interaction.member;
        const makeBaseEmbed = (member) => {
            return new EmbedBuilder()
                .setColor(member.displayHexColor || '#00FFFF')
                .setAuthor({ name: member.user.tag, iconURL: member.displayAvatarURL() })
                .setThumbnail(member.displayAvatarURL())
                .addFields({ name: 'Identidade', value: `ID: \`${member.id}\` • Usuário: ${member} • Tag: ${member.user.tag}`, inline: false }, { name: 'Conta', value: `Criada em: \`${m(member.user.createdAt).format('LLL')}\` • ${m(member.user.createdAt).startOf('day').fromNow()}`, inline: false }, { name: 'Entrou no servidor', value: `\`${m(member.joinedAt || new Date()).format('LLL')}\` • ${member.joinedAt ? m(member.joinedAt).fromNow() : 'Desconhecido'}`, inline: false })
                .setFooter({ text: `${guild.name}`, iconURL: guild.iconURL({ extension: 'png' }) || undefined });
        };
        const baseEmbed = makeBaseEmbed(target);
        const menu = new StringSelectMenuBuilder()
            .setCustomId('userinfo-menu')
            .setPlaceholder('Veja mais informações')
            .addOptions([
            { label: 'Cargos', value: 'user-roles' },
            { label: 'Permissões', value: 'user-perms' },
            { label: 'Avatar', value: 'user-avatar' },
            { label: 'Banner', value: 'user-banner' },
            { label: 'Badges', value: 'user-badges' },
            { label: 'Atividades', value: 'user-activities' }
        ]);
        const backMenu = new StringSelectMenuBuilder().setCustomId('userinfo-back').addOptions([{ label: 'Voltar', value: 'back' }]);
        const row = new ActionRowBuilder().addComponents(menu);
        const rowBack = new ActionRowBuilder().addComponents(backMenu);
        const reply = await safeInteractionReply(interaction, { embeds: [baseEmbed], components: [row], ephemeral: true });
        if (!reply) {
            await safeInteractionReply(interaction, { content: 'Erro ao enviar a interface de usuário.', ephemeral: true });
            return;
        }
        const collector = reply.createMessageComponentCollector({ componentType: ComponentType.StringSelect, time: 60_000 });
        collector.on('collect', async (select) => {
            if (select.user.id !== author.id)
                return select.reply({ content: 'Apenas o autor pode usar isso.', ephemeral: true });
            await select.deferUpdate();
            const value = select.values[0];
            if (value === 'user-roles') {
                const roles = target.roles.cache
                    .sort((a, b) => b.position - a.position)
                    .map(r => r.toString())
                    .slice(0, -1);
                const embed = new EmbedBuilder()
                    .setColor(target.displayHexColor || '#00FFFF')
                    .setTitle(`Cargos de ${target.user.tag}`)
                    .addFields({ name: `Total de cargos: ${roles.length}`, value: roles.length ? roles.join(', ') : 'Nenhum!', inline: false });
                await reply.edit({ embeds: [embed], components: roles.length ? [rowBack] : [row] }).catch(() => { });
            }
            else if (value === 'user-perms') {
                const permsMap = {
                    CREATE_INSTANT_INVITE: '`Criar convite instantâneo`',
                    KICK_MEMBERS: '`Expulsar membros`',
                    BAN_MEMBERS: '`Banir membros`',
                    ADMINISTRATOR: '`Administrador`',
                    MANAGE_CHANNELS: '`Gerenciar canais`',
                    MANAGE_GUILD: '`Gerenciar servidor`',
                    ADD_REACTIONS: '`Adicionar reações`',
                    VIEW_AUDIT_LOG: '`Ver registro de auditoria`',
                    PRIORITY_SPEAKER: '`Voz prioritária`',
                    STREAM: '`Ao vivo`',
                    VIEW_CHANNEL: '`Ver canais`',
                    SEND_MESSAGES: '`Enviar mensagens`',
                    SEND_TTS_MESSAGES: '`Enviar mensagens em TTS`',
                    MANAGE_MESSAGES: '`Gerenciar mensagens`',
                    EMBED_LINKS: '`Enviar links`',
                    ATTACH_FILES: '`Enviar anexos`',
                    READ_MESSAGE_HISTORY: '`Ver histórico de mensagens`',
                    MENTION_EVERYONE: '`Mencionar everyone e cargos`',
                    USE_EXTERNAL_EMOJIS: '`Usar emojis externos`',
                    USE_EXTERNAL_STICKERS: '`Usar figurinhas externas`',
                    VIEW_GUILD_INSIGHTS: '`Ver análises do servidor`',
                    CONNECT: '`Conectar em call`',
                    SPEAK: '`Falar em call`',
                    MUTE_MEMBERS: '`Mutar membros`',
                    DEAFEN_MEMBERS: '`Ensurdecer membros`',
                    MOVE_MEMBERS: '`Mover membros`',
                    USE_VAD: '`Utilizar detecção de voz`',
                    CHANGE_NICKNAME: '`Alterar apelido`',
                    MANAGE_NICKNAMES: '`Gerenciar apelidos`',
                    MANAGE_ROLES: '`Gerenciar cargos`',
                    MANAGE_WEBHOOKS: '`Gerenciar webhooks`',
                    MANAGE_EMOJIS_AND_STICKERS: '`Gerenciar emojis e figurinhas`',
                    USE_APPLICATION_COMMANDS: '`Utilizar comandos slash (/)`',
                    REQUEST_TO_SPEAK: '`Pedir para falar`',
                    MANAGE_EVENTS: '`Gerenciar eventos`',
                    MANAGE_THREADS: '`Gerenciar threads`',
                    CREATE_PUBLIC_THREADS: '`Criar threads públicas`',
                    CREATE_PRIVATE_THREADS: '`Criar threads privadas`',
                    SEND_MESSAGES_IN_THREADS: '`Falar em threads`',
                    START_EMBEDDED_ACTIVITIES: '`Iniciar atividades`',
                    MODERATE_MEMBERS: '`Gerenciar moderação do servidor`'
                };
                const permsArray = target.permissions.toArray().map((p) => permsMap[p]).filter(Boolean);
                const embed = new EmbedBuilder()
                    .setColor(target.displayHexColor || '#00FFFF')
                    .setTitle(`Permissões de ${target.user.tag}`)
                    .addFields({ name: 'Permissões', value: permsArray.length ? permsArray.join(', ') : 'Nenhuma', inline: false });
                await reply.edit({ embeds: [embed], components: [rowBack] }).catch(() => { });
            }
            else if (value === 'back') {
                await reply.edit({ embeds: [baseEmbed], components: [row] }).catch(() => { });
            }
            else if (value === 'user-avatar') {
                const avatarUrl = target.user.displayAvatarURL({ size: 1024, forceStatic: false });
                const embed = new EmbedBuilder()
                    .setColor(target.displayHexColor || '#00FFFF')
                    .setTitle(`Avatar de ${target.user.tag}`)
                    .setImage(avatarUrl)
                    .setDescription(`[Baixar](${avatarUrl})`);
                await reply.edit({ embeds: [embed], components: [rowBack] }).catch(() => { });
            }
            else if (value === 'user-banner') {
                const fetched = await target.user.fetch().catch(() => null);
                const bannerUrl = fetched?.bannerURL?.({ size: 1024 }) || null;
                const embed = new EmbedBuilder()
                    .setColor(target.displayHexColor || '#00FFFF')
                    .setTitle(`Banner de ${target.user.tag}`)
                    .setImage(bannerUrl)
                    .setDescription(bannerUrl ? `[Baixar](${bannerUrl})` : 'Este usuário não possui banner.');
                await reply.edit({ embeds: [embed], components: [rowBack] }).catch(() => { });
            }
            else if (value === 'user-badges') {
                const fetched = await target.user.fetch().catch(() => null);
                const flags = fetched?.flags;
                const flagsArray = flags?.toArray?.() || [];
                const pretty = {
                    Staff: '`Funcionário Discord`',
                    Partner: '`Parceiro Discord`',
                    Hypesquad: '`HypeSquad`',
                    HypesquadOnlineHouse1: '`Bravery`',
                    HypesquadOnlineHouse2: '`Brilliance`',
                    HypesquadOnlineHouse3: '`Balance`',
                    BugHunterLevel1: '`Bug Hunter`',
                    BugHunterLevel2: '`Bug Hunter Nível 2`',
                    EarlySupporter: '`Apoiador inicial`',
                    VerifiedDeveloper: '`Desenvolvedor verificado (antigo)`',
                    CertifiedModerator: '`Moderador certificado`',
                    ActiveDeveloper: '`Desenvolvedor Ativo`'
                };
                const list = flagsArray.map((f) => pretty[f] || `\`${f}\``);
                const embed = new EmbedBuilder()
                    .setColor(target.displayHexColor || '#00FFFF')
                    .setTitle(`Badges de ${target.user.tag}`)
                    .addFields({ name: 'Badges', value: list.length ? list.join(', ') : 'Nenhuma', inline: false });
                await reply.edit({ embeds: [embed], components: [rowBack] }).catch(() => { });
            }
            else if (value === 'user-activities') {
                const pres = target.presence;
                const activities = pres?.activities || [];
                const status = pres?.status || 'offline';
                const lines = activities.map(a => {
                    const typeMap = { 0: 'Jogando', 1: 'Transmitindo', 2: 'Ouvindo', 3: 'Assistindo', 4: 'Competindo', 5: 'Personalizado' };
                    const t = typeMap[a.type] || 'Atividade';
                    const name = a.name || 'Desconhecido';
                    const details = a.details ? ` • ${a.details}` : '';
                    const state = a.state ? ` • ${a.state}` : '';
                    return `• ${t}: ${name}${details}${state}`;
                });
                const embed = new EmbedBuilder()
                    .setColor(target.displayHexColor || '#00FFFF')
                    .setTitle(`Atividades de ${target.user.tag}`)
                    .addFields({ name: 'Status', value: `\`${status}\``, inline: true }, { name: 'Atividades', value: lines.length ? lines.join('\n') : 'Nenhuma', inline: false });
                await reply.edit({ embeds: [embed], components: [rowBack] }).catch(() => { });
            }
        });
        collector.on('end', () => {
            reply.edit({ components: [] }).catch(() => { });
        });
        return;
    }
});
