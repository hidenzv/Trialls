import { createEvent } from '#base';
import { getQuickDB } from '#database/quickAdapter.js';
const db = getQuickDB();
export default createEvent({
    name: 'autorole-on-join',
    event: 'guildMemberAdd',
    async run(member) {
        try {
            const autorole = await db.get(`autorole_${member.guild.id}`);
            if (!autorole?.enabled)
                return;
            const roleId = autorole.role;
            if (!roleId)
                return;
            const role = member.guild.roles.cache.get(roleId);
            if (!role)
                return;
            const botMember = member.guild.members.me;
            if (!botMember)
                return;
            if (role.position >= botMember.roles.highest.position)
                return;
            // Garantir que temos uma instância atualizada do membro (evita Unknown Member se o membro não estiver no cache)
            let targetMember = null;
            try {
                targetMember = await member.guild.members.fetch(member.id);
            }
            catch (err) {
                // fetch pode falhar se o membro não existir mais
                targetMember = null;
            }
            if (!targetMember) {
                // membro não disponível — ignorar sem lançar
                return;
            }
            try {
                await targetMember.roles.add(roleId, 'Automatic - Autorole');
            }
            catch (err) {
                // Suprimir qualquer erro esperado — não gerar logs para este handler.
                return;
            }
        }
        catch (err) {
            console.error('[autorole event] unexpected error', err);
        }
    },
});
