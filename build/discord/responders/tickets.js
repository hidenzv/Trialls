import { createResponder, ResponderType } from '#base';
import { db as mongoDb, mongoEnabled } from '../../database/index.js';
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

    // Debug
    try { console.log(`[tickets][post] click by=${interaction.user?.id} guild=${interaction.guildId}`); } catch (e) { }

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
              console.log(`[tickets][post] existing panel found message=${existing.messageId}, editing instead of sending new`);
              // keep published panel public: only include the user select row
              await msg.edit({ embeds: [embed], components: [rowUser] }).catch(() => null);
              try { await interaction.followUp({ ephemeral: true, content: 'Painel atualizado (já estava publicado).'}); } catch (_) { }
              return;
            }
          }
        } catch (e) {
          /* ignore fetch/edit errors and fall through to send new */
        }
      }
    } catch (e) { /* ignore read errors */ }

    // Attempt to post the panel publicly in the channel where the button was pressed
    // Use an atomic claim in Mongo (ticketsPostClaim) that only allows the claimer to publish.
    let claimAcquired = false;
    let claimId = null;

    // helper: try to acquire claim atomically and handle different driver return shapes
    async function tryAcquireClaim(guildId, ownerId, attemptExpires) {
      if (!mongoEnabled || !mongoDb || !mongoDb.guilds) return null;
      const now = Date.now();
      const filter = {
        id: guildId,
        $and: [
          { $or: [{ 'ticketsPanel.messageId': { $exists: false } }, { 'ticketsPanel.messageId': null }] },
          { $or: [{ 'ticketsPostClaim.expires': { $lt: now } }, { ticketsPostClaim: { $exists: false } }] }
        ]
      };
      const set = { ticketsPostClaim: { owner: ownerId || null, id: attemptExpires.id, expires: attemptExpires.expires } };
      try {
        const res = await mongoDb.guilds.findOneAndUpdate(filter, { $set: set }, { upsert: true, returnDocument: 'after' }).catch((err) => { console.log('[tickets][claim] findOneAndUpdate error', err && err.message); return null; });
        // driver may return { value: doc } or doc directly — normalize
        const doc = res ? (res.value ? res.value : res) : null;
        if (doc && doc.ticketsPostClaim && doc.ticketsPostClaim.id === attemptExpires.id) {
          return doc;
        }
        // not acquired
        return doc || null;
      }
      catch (e) {
        console.log('[tickets][claim] mongo claim error', e && e.message);
        return null;
      }
    }

    try {
      // First attempt: try to acquire a claim only when there's no published panel yet
      if (mongoEnabled && mongoDb && mongoDb.guilds) {
        try {
          const instanceId = process.env.INSTANCE_ID || `pid-${process.pid}`;
          claimId = `${interaction.user?.id || 'unknown'}:${Date.now()}:${instanceId}`;
          const expires = Date.now() + 8000; // claim valid for 8s
          const doc = await tryAcquireClaim(guildId, interaction.user?.id || null, { id: claimId, expires });
          if (doc && doc.ticketsPostClaim && doc.ticketsPostClaim.id === claimId) {
            claimAcquired = true;
            console.log(`[tickets][claim] acquired claim id=${claimId} guild=${guildId} instance=${process.pid}`);
          }
          else {
            console.log(`[tickets][claim] failed to acquire claim guild=${guildId} instance=${process.pid}`);
            try {
              const current = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null);
              try { console.log('[tickets][claim] current guild doc (on fail):', JSON.stringify({ ticketsPanel: current?.ticketsPanel || null, ticketsPostClaim: current?.ticketsPostClaim || null })); } catch (_) { }
            } catch (e) { }
          }
        }
        catch (e) { console.log('[tickets][claim] mongo claim error', e && e.message); }
      }

      // If we didn't get a claim, poll briefly (checking Mongo first) to see if another process published
      if (!claimAcquired) {
        try { console.log('[tickets][post] failed to acquire mongo claim — polling for existing panel (short wait)'); } catch (e) { }
        const key = `tickets_panel_${guildId}`;
        const maxAttempts = 8;
        const delay = 250;
        let found = null;
        for (let i = 0; i < maxAttempts; i++) {
          try {
            let ex = null;
            try {
              if (mongoEnabled && mongoDb && mongoDb.guilds) {
                const g = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null);
                if (g && g.ticketsPanel) ex = g.ticketsPanel;
              }
            } catch (e) { }
            if (ex && ex.messageId) { found = ex; break; }
          }
          catch (e) { }
          await new Promise(res => setTimeout(res, delay));
        }
        if (found) {
          try {
            const ch = interaction.guild?.channels.cache.get(found.channelId) || interaction.channel;
            if (ch && ch.isTextBased && ch.isTextBased()) {
              const m = await ch.messages.fetch(found.messageId).catch(() => null);
              if (m) {
                console.log(`[tickets][post] other process published panel message=${found.messageId}, editing instead of sending`);
                // keep published panel public: only include the user select row
                await m.edit({ embeds: [embed], components: [rowUser] }).catch(() => null);
                try { await interaction.followUp({ ephemeral: true, content: 'Painel atualizado (publicado por outro processo).'}); } catch (_) { }
                return;
              }
            }
          }
          catch (e) { }
        }

        // Second attempt: try to acquire claim one more time before giving up
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
          try {
            const instanceId2 = process.env.INSTANCE_ID || `pid-${process.pid}`;
            const claimId2 = `${interaction.user?.id || 'unknown'}:${Date.now()}:${instanceId2}`;
            const expires2 = Date.now() + 8000;
            const doc2 = await tryAcquireClaim(guildId, interaction.user?.id || null, { id: claimId2, expires: expires2 });
            if (doc2 && doc2.ticketsPostClaim && doc2.ticketsPostClaim.id === claimId2) {
              claimAcquired = true;
              claimId = claimId2;
              console.log(`[tickets][claim] acquired claim (2nd attempt) id=${claimId} guild=${guildId} instance=${process.pid}`);
            }
            else {
              console.log(`[tickets][claim] 2nd attempt failed guild=${guildId} instance=${process.pid}`);
              try {
                const current2 = await mongoDb.guilds.findOne({ id: guildId }).catch(() => null);
                try { console.log('[tickets][claim] current guild doc (on 2nd fail):', JSON.stringify({ ticketsPanel: current2?.ticketsPanel || null, ticketsPostClaim: current2?.ticketsPostClaim || null })); } catch (_) { }
              } catch (e) { }
            }
          }
          catch (e) { console.log('[tickets][claim] mongo claim 2nd attempt error', e && e.message); }
        }

        // If still no claim, abort to avoid duplicates
        if (!claimAcquired) {
          try { await interaction.followUp?.({ ephemeral: true, content: 'Não foi possível publicar o painel agora (concorrência). Tente novamente em alguns segundos.' }); } catch (_) { }
          console.log(`[tickets][post] aborting publish due to no claim acquired guild=${guildId} instance=${process.pid}`);
          return;
        }
      }

      // We have the claim — proceed to send the message
      const ch = interaction.channel;
      if (!ch) throw new Error('Canal não encontrado');
      // publish only the user select row to the public channel
      const msg = await ch.send({ embeds: [embed], components: [rowUser] });
      console.log(`[tickets][post] sent new panel message=${msg.id} channel=${msg.channelId} instance=${process.pid}`);
      // Persist message id + channel in the same key the events code expects
      const key = `tickets_panel_${guildId}`;
      const panelObj = (panel && typeof panel === 'object') ? { ...panel } : {};
      panelObj.messageId = msg.id;
      panelObj.channelId = msg.channelId || msg.channel?.id || ch.id;
      try {
        if (mongoEnabled && mongoDb && mongoDb.guilds) {
          await mongoDb.guilds.updateOne({ id: guildId, 'ticketsPostClaim.id': claimId }, { $set: { ticketsPanel: panelObj }, $unset: { ticketsPostClaim: "" } }, { upsert: true }).catch(() => null);
          console.log(`[tickets][post] mongo write complete guild=${guildId} message=${msg.id} instance=${process.pid}`);
        }
      }
      catch (e) { console.log('[tickets][post] mongo write failed', e && e.message); }
      

      // Try to inform the admin who clicked the button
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
    finally {
      // release mongo claim if we acquired it
      try {
        if (claimAcquired && mongoEnabled && mongoDb && mongoDb.guilds) {
          await mongoDb.guilds.updateOne({ id: guildId, 'ticketsPostClaim.id': claimId }, { $unset: { ticketsPostClaim: "" } }).catch(() => null);
          console.log(`[tickets][claim] released claim id=${claimId} guild=${guildId} instance=${process.pid}`);
        }
      }
      catch (e) { }
    }
  }
});
