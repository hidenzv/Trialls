import { ShardingManager } from 'discord.js';
import { env } from '#env';
// Manager de shards: inicia N shards automaticamente baseado na recomendação do Discord
const shards = process.env.SHARDS ? Number(process.env.SHARDS) : 'auto';
const manager = new ShardingManager('./build/index.js', {
    token: env.BOT_TOKEN,
    totalShards: shards,
    respawn: true,
    shardList: undefined
});
manager.on('shardCreate', shard => {
    console.log(`[Shards] Iniciando shard #${shard.id}`);
});
manager.spawn().catch(err => {
    console.error('Falha ao spawnar shards:', err);
    process.exit(1);
});
