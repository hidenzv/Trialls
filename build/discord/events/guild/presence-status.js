import { createEvent } from '#base';
import { ActivityType } from 'discord.js';
export default createEvent({
    name: 'presence-status',
    event: 'ready',
    async run(client) {
        try {
            const set = () => {
                try {
                    const count = client.guilds.cache.size ?? 0;
                    const formatted = count.toLocaleString('en-US');
                    const text = `/help | ${formatted} servers`;
                    client.user?.setActivity(text, { type: ActivityType.Playing });
                }
                catch (e) {
                    // silencioso
                }
            };
            // Inicializa imediatamente
            set();
            // Atualiza periodicamente (a cada 60s)
            setInterval(() => set(), 60_000).unref?.();
        }
        catch (err) {
            console.error('[presence-status] erro:', err);
        }
    },
});
