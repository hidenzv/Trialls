export {};
/*    const func = funcs.find(f => f.nome === nome);
    if (!func) { await interaction.reply({ content: 'Função inválida.', ephemeral: true }); return; }

    const parent = interaction.channel;
    if (!parent || parent.type !== ChannelType.GuildText) { await interaction.reply({ content: 'Canal inválido.', ephemeral: true }); return; }

    const thread = await parent.threads.create({
      name: `-${func.nome} • ${interaction.user.username} • ${interaction.user.id}`,
      autoArchiveDuration: 1440,
      reason: 'Ticket aberto',
    });

    const embed = new EmbedBuilder()
      .setTitle(func.nome)
      .setDescription(func.desc)
      .setColor(panel?.cor ?? '#5865F2');
    if (func.banner) embed.setImage(func.banner);

    const adminRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId('ticket_admin_notify').setLabel('Notificar').setStyle(ButtonStyle.Primary),
      new ButtonBuilder().setCustomId('ticket_admin_rename').setLabel('Renomear').setStyle(ButtonStyle.Secondary),
      new ButtonBuilder().setCustomId('ticket_admin_delete_save').setLabel('Deletar e Salvar').setStyle(ButtonStyle.Danger)
    );

    await thread.send({ content: `@${interaction.user.username}`, embeds: [embed], components: [adminRow] });
    await interaction.reply({ content: 'Ticket criado.', ephemeral: true });
  }
});
*/
/*
/* export const adminNotify = createResponder({
    const list = (await qdb.get(`tickets_functions_${guildId}`)) as any[] || [];
    if (!list.length) { await interaction.reply({ content: 'Nenhuma função cadastrada.', ephemeral: true }); return; }
    const modal = new ModalBuilder().setCustomId('ticket_panel_edit_modal').setTitle('Editar Função');
    const fields = [
      new TextInputBuilder().setCustomId('nome').setLabel('Nome da função').setStyle(TextInputStyle.Short).setRequired(true),
      new TextInputBuilder().setCustomId('pre').setLabel('Nova pré descrição (opcional)').setStyle(TextInputStyle.Short).setRequired(false),
      new TextInputBuilder().setCustomId('desc').setLabel('Nova descrição (opcional)').setStyle(TextInputStyle.Paragraph).setRequired(false),
      new TextInputBuilder().setCustomId('banner').setLabel('Novo banner (opcional)').setStyle(TextInputStyle.Short).setRequired(false),
      new TextInputBuilder().setCustomId('emoji').setLabel('Novo emoji (opcional)').setStyle(TextInputStyle.Short).setRequired(false),
    ];
    modal.addComponents(...fields.map(f => new ActionRowBuilder<TextInputBuilder>().addComponents(f)));
    await interaction.showModal(modal);
  }
}); */
/* export const panelEditSubmit = createResponder({
  customId: 'ticket_panel_edit_modal',
  types: [ResponderType.Modal] as const,
  cache: 'cached',
  async run(interaction: ModalSubmitInteraction) {
    if (!interaction.inGuild()) { await interaction.reply({ content: 'Use em servidor.', ephemeral: true }); return; }
    await interaction.deferReply({ ephemeral: true }).catch(() => {});
    const guildId = interaction.guildId!;
    const nome = interaction.fields.getTextInputValue('nome');
    const pre = interaction.fields.getTextInputValue('pre') || undefined;
    const desc = interaction.fields.getTextInputValue('desc') || undefined;
    const banner = interaction.fields.getTextInputValue('banner') || undefined;
    const emoji = interaction.fields.getTextInputValue('emoji') || undefined;
    const key = `tickets_functions_${guildId}`;
    const list = (await qdb.get(key)) as any[] || [];
    const idx = list.findIndex(f => f.nome.toLowerCase() === nome.toLowerCase());
    if (idx === -1) { await interaction.editReply({ content: 'Função não encontrada.' }); return; }
    const f = list[idx];
    list[idx] = { ...f, pre: pre ?? f.pre, desc: desc ?? f.desc, banner: banner ?? f.banner, emoji: emoji ?? f.emoji };
    await qdb.set(key, list);
    await interaction.editReply({ content: 'Função editada.' });
  }
}); */
// Painel: remover função
/* export const panelRemoveOpen = createResponder({
  customId: 'ticket_panel_remove',
  types: [ResponderType.Button] as const,
  cache: 'cached',
  async run(interaction: ButtonInteraction) {
    const modal = new ModalBuilder().setCustomId('ticket_panel_remove_modal').setTitle('Remover Função');
    const field = new TextInputBuilder().setCustomId('nome').setLabel('Nome da função').setStyle(TextInputStyle.Short).setRequired(true);
    modal.addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(field));
    await interaction.showModal(modal);
  }
}); */
/* export const panelRemoveSubmit = createResponder({
  customId: 'ticket_panel_remove_modal',
  types: [ResponderType.Modal] as const,
  cache: 'cached',
  async run(interaction: ModalSubmitInteraction) {
    if (!interaction.inGuild()) { await interaction.reply({ content: 'Use em servidor.', ephemeral: true }); return; }
    await interaction.deferReply({ ephemeral: true }).catch(() => {});
    const guildId = interaction.guildId!;
    const nome = interaction.fields.getTextInputValue('nome');
    const key = `tickets_functions_${guildId}`;
    const list = (await qdb.get(key)) as any[] || [];
    const next = list.filter(f => f.nome.toLowerCase() !== nome.toLowerCase());
    await qdb.set(key, next);
    await interaction.editReply({ content: 'Função removida.' });
  }
}); */
// Painel: postar mensagem (usa config atual)
/* export const panelPost = createResponder({
  customId: 'ticket_panel_post',
  types: [ResponderType.Button] as const,
  cache: 'cached',
  async run(interaction: ButtonInteraction) {
    if (!interaction.inGuild()) { await interaction.reply({ content: 'Use em servidor.', ephemeral: true }); return; }
    const guildId = interaction.guildId!;
    const panel = (await qdb.get(`tickets_panel_${guildId}`)) as any;
    const funcs = (await qdb.get(`tickets_functions_${guildId}`)) as any[] || [];
    const embed = new EmbedBuilder()
      .setTitle(panel?.titulo ?? 'Central de Atendimento | Tickets')
      .setDescription(panel?.descricao ?? 'Selecione uma opção para abrir atendimento.')
      .setColor(panel?.cor ?? '#5865F2');
    if (panel?.banner) embed.setImage(panel.banner);
    const menu = new StringSelectMenuBuilder()
      .setCustomId('ticket_select')
      .setPlaceholder('Clique aqui para ver as opções')
      .addOptions((funcs.length ? funcs : [{ nome: 'Sem opções', pre: 'Adicione funções no painel' }])
        .slice(0,25)
        .map((f: any) => ({ label: f.nome, description: (f.pre||'').slice(0,100), value: f.nome === 'Sem opções' ? 'ticket:none' : `ticket:${f.nome}` }))
      )
      .setDisabled(funcs.length === 0);
    const rowUser = new ActionRowBuilder<StringSelectMenuBuilder>().addComponents(menu);
    await interaction.reply({ content: 'Painel postado.', ephemeral: true });
    await interaction.channel?.send({ embeds: [embed], components: [rowUser] });
  }
}); */
