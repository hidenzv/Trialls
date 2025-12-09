import { createCommand } from '#base';
import { getQuickDB } from '#database/quickAdapter.js';
import { safeInteractionReply } from '../../utils/discordSafe.js';

const db = getQuickDB();

export default createCommand({
  name: 'dbcheck',
  description: 'Debug: mostra chaves/valores do DB para este servidor (admin only)',
  defaultMemberPermissions: [],
  async run(interaction) {
    const guild = interaction.guild;
    if (!guild) return interaction.reply({ content: 'Use em um servidor.', ephemeral: true });
    // somente dono do servidor ou administrador
    const perms = interaction.memberPermissions ?? interaction.member?.permissions;
    if (!perms || !perms.has?.(0x8)) {
      return interaction.reply({ content: 'Somente administradores podem usar.', ephemeral: true });
    }
    await interaction.deferReply({ ephemeral: true }).catch(() => null);
    try {
      const gid = guild.id;
      const keysToCheck = [
        `defense_${gid}`,
        `defense_${gid}.log`,
        `logs_${gid}`,
        `logs_modal_${gid}`,
        `autorole_${gid}`,
        `ant_delete_role_${gid}`,
        `ant_delete_channel_${gid}`,
        `ant_manual_ban_${gid}`,
        `ant_link_${gid}`,
        `antspam_${gid}`,
        `antfake_${gid}`,
        `tickets_panel_${gid}`,
        `tickets_functions_${gid}`,
        `tickets_logs_${gid}`,
      ];
      const out = [];
      for (const k of keysToCheck) {
        try {
          const v = await db.get(k);
          out.push({ k, v });
        }
        catch (e) {
          out.push({ k, v: `<error: ${String(e).slice(0,200)}>` });
        }
      }
      // also list any guild_ doc
      try {
        const gdoc = await db.get(`guild_${gid}`);
        out.push({ k: `guild_${gid}`, v: gdoc ? gdoc : null });
      }
      catch { }
      const entries = out.map(i => {
        const val = typeof i.v === 'object'
          ? '```json\n' + JSON.stringify(i.v, null, 2).slice(0, 1900) + '\n```'
          : `\`${String(i.v)}\``;
        return `**${i.k}** → ${val}`;
      });

      // split into chunks <= 1900 chars to avoid Discord 2000 limit
      const MAX = 1900;
      const chunks = [];
      let cur = '';
      for (const e of entries) {
        if (!cur) {
          cur = e;
          continue;
        }
        if ((cur.length + 2 + e.length) > MAX) {
          chunks.push(cur);
          cur = e;
        }
        else {
          cur += '\n\n' + e;
        }
      }
      if (cur)
        chunks.push(cur);

      if (chunks.length === 0) {
        await interaction.editReply({ content: 'Nenhum valor encontrado.', ephemeral: true });
        return;
      }

      // send first chunk via editReply, others via followUp
      try {
        await interaction.editReply({ content: chunks[0], ephemeral: true });
      }
      catch (e) {
        // fallback: use safeInteractionReply if editReply fails
        await safeInteractionReply(interaction, { content: chunks[0], ephemeral: true });
      }

      for (let i = 1; i < chunks.length; i++) {
        // use followUp to send the remaining chunks
        await safeInteractionReply(interaction, { content: chunks[i], ephemeral: true });
      }

      // if there were too many chunks (edge case), attach full output as file
      if (chunks.length > 10) {
        const full = entries.join('\n\n');
        const buffer = Buffer.from(full, 'utf8');
        await safeInteractionReply(interaction, { files: [{ attachment: buffer, name: `dbcheck_${gid}.txt` }], ephemeral: true });
      }
    }
    catch (err) {
      await interaction.editReply({ content: `Erro: ${String(err)}`, ephemeral: true }).catch(() => null);
    }
  }
});
