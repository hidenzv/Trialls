import { createResponder, ResponderType } from '#base';
import { db as mongoDb, mongoEnabled, qdb } from '../../database/index.js';
import { EmbedBuilder, ActionRowBuilder, StringSelectMenuBuilder, StringSelectMenuOptionBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';

export {};

createResponder({
  customId: 'ticket_panel_post',
  types: [ResponderType.Button],
  cache: 'cached',
  async run(interaction) {
    if (!interaction.inGuild()) {
      await interaction.reply({ content: 'Use em servidor.', ephemeral: true }).catch(() => { });
      return;
    }
    const guildId = interaction.guildId;
    // Use Mongo as the single source of truth for the panel and functions
    let panel = {};
    let funcs = [];
    try {
      if (mongoEnabled && mongoDb && mongoDb.guilds) {
        const g = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null) || {};
        panel = g.ticketsPanel || {};
        funcs = Array.isArray(g.ticketsFunctions) ? g.ticketsFunctions : [];
      }
    }
    catch (e) { panel = {}; funcs = []; }

    function resolveColor(c) {
      const fallback = 0x5865F2;
      try {
        if (typeof c === 'number') {
          if (c >= 0 && c <= 0xFFFFFF) return c;
          return fallback;
        }
        if (typeof c === 'string') {
          const s = c.trim();
          const hex = s.startsWith('#') ? s.slice(1) : s;
          if (/^[0-9a-fA-F]{6}$/.test(hex)) return parseInt(hex, 16);
          return fallback;
        }
      } catch (e) { }
      return fallback;
    }

    const embed = new EmbedBuilder()
      .setTitle(panel?.titulo ?? 'Central de Atendimento | Tickets')
      .setDescription(panel?.descricao ?? 'Selecione uma opção para abrir atendimento.')
      .setColor(resolveColor(panel?.cor));
    if (panel?.banner) embed.setImage(panel.banner);

    const menu = new StringSelectMenuBuilder()
      .setCustomId('ticket_select')
      .setPlaceholder('Clique aqui para ver as opções')
      .addOptions((() => {
        const source = (funcs.length ? funcs : [{ nome: 'Sem opções', pre: 'Adicione funções no painel', desc: '', banner: null }]);
        const seen = new Set();
        const options = [];
        for (const raw of source) {
          if (options.length >= 25) break;
          const nome = typeof raw?.nome === 'string' && raw.nome.trim().length ? raw.nome.trim() : 'Opção';
          const pre = typeof raw?.pre === 'string' ? raw.pre : '';
          const val = nome === 'Sem opções' ? 'ticket:none' : `ticket:${nome}`;
          if (seen.has(val)) continue;
          seen.add(val);
          const opt = new StringSelectMenuOptionBuilder().setLabel(nome).setValue(val);
          const desc = pre.slice(0, 100);
          if (desc.length > 0) opt.setDescription(desc);
          // apply emoji to select option if configured
          try {
            const rawEmoji = typeof raw?.emoji === 'string' ? raw.emoji.trim() : '';
            if (rawEmoji) {
              const m = rawEmoji.match(/^<(a?):([^:>]+):(\d+)>$/);
              if (m) {
                const animated = !!m[1];
                const name = m[2];
                const id = m[3];
                opt.setEmoji({ id: id, name: name, animated: animated });
              }
              else if (/^<:emoji:(\d+)>$/.test(rawEmoji)) {
                const mm = rawEmoji.match(/^<:emoji:(\d+)>$/);
                if (mm) opt.setEmoji({ id: mm[1] });
              }
              else {
                opt.setEmoji(rawEmoji);
              }
            }
          }
          catch (e) { }
          options.push(opt);
        }
        return options;
      })())
      .setDisabled(funcs.length === 0);

    const rowUser = new ActionRowBuilder().addComponents(menu);

    // Keep embed clean: do not append functions list here. Functions are visible in the select menu.

    // debug logs removed

    // Acknowledge interaction and disable the 'Postar mensagem' button on the admin message to avoid races
    try {
      // attempt to disable the post button in the original message components
      const msg = interaction.message;
      if (msg && msg.edit) {
        try {
          const comps = msg.components.map(r => {
            // map through each component row and disable any button with customId 'ticket_panel_post'
            const row = r.toJSON();
            if (!row.components) return r;
            const newRow = { ...row };
            newRow.components = row.components.map(c => ({ ...c, disabled: c.custom_id === 'ticket_panel_post' ? true : c.disabled }));
            return newRow;
          });
          // try editing original message to disable button (best-effort)
          try { await interaction.update({ components: comps }); } catch (e) { try { await msg.edit({ components: comps }).catch(() => null); } catch (_) { } }
        } catch (e) { }
      } else {
        try { await interaction.deferUpdate(); } catch (_) { }
      }
    } catch (e) { /* ignore */ }

    // Avoid double-post: if a panel message already exists (in Mongo or qdb), try to edit it instead
    try {
      const key = `tickets_panel_${guildId}`;
      let existing = null;
      try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
          const g = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null) || {};
          existing = g.ticketsPanel || null;
        }
      }
      catch (e) { existing = null; }
      if (existing && existing.messageId && existing.channelId) {
        try {
          const ch = interaction.guild?.channels.cache.get(existing.channelId) || interaction.channel;
          if (ch && ch.isTextBased && ch.isTextBased()) {
            const msg = await ch.messages.fetch(existing.messageId).catch(() => null);
            if (msg) {
              // existing panel found; editing instead of sending new
              // keep published panel public: only include the user select row
              await msg.edit({ embeds: [embed], components: [rowUser] }).catch(() => null);
              try { await interaction.followUp({ ephemeral: true, content: 'Painel atualizado (já estava publicado).'}); } catch (_) { }
              return;
            }
            else {
              // Message referenced by ticketsPanel not found — clear the orphaned reference
              try {
                if (mongoEnabled && mongoDb && mongoDb.guilds) {
                  await mongoDb.guilds.updateOne({ id: guildId, 'ticketsPanel.messageId': existing.messageId }, { $unset: { 'ticketsPanel.messageId': '', 'ticketsPanel.channelId': '' } }).catch(() => null);
                }
              }
              catch (e) { }
              // fall through to attempt publishing
            }
          }
        } catch (e) {
          /* ignore fetch/edit errors and fall through to send new */
        }
      }
    } catch (e) { /* ignore read errors */ }

    // Attempt to post the panel publicly in the channel where the button was pressed
    // Simplified: no claim/polling. Always publish, persisting to Mongo when available, otherwise fallback to qdb.
    try {
      const ch = interaction.channel;
      if (!ch) throw new Error('Canal não encontrado');
      const msg = await ch.send({ embeds: [embed], components: [rowUser] });
      const panelObj = (panel && typeof panel === 'object') ? { ...panel } : {};
      panelObj.messageId = msg.id;
      panelObj.channelId = msg.channelId || msg.channel?.id || ch.id;
      try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
          await mongoDb.guilds.updateOne({ id: guildId }, { $set: { ticketsPanel: panelObj } }, { upsert: true }).catch(() => null);
        }
        else {
          await qdb.set(`tickets_panel_${guildId}`, panelObj).catch(() => null);
        }
      }
      catch (e) { }
      try {
        await interaction.followUp({ ephemeral: true, content: 'Painel postado.' });
      }
      catch (e) {
        try { await interaction.editReply?.({ content: 'Painel postado.' }); } catch (_) { }
      }
    }
    catch (err) {
      try {
        await interaction.followUp({ ephemeral: true, content: 'Erro ao postar painel.' });
      }
      catch (_) { }
    }
  }
});
