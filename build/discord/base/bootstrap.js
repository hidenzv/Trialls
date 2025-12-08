import { env } from "#env";
import { CustomItents, CustomPartials } from "@magicyan/discord";
import ck from "chalk";
import { Client, Options, version as djsVersion } from "discord.js";
import { Constatic } from "./app.js";
import { baseErrorHandler } from "./base.error.js";
import { runtimeDisplay } from "./base.version.js";
import { BaseCommandHandlers } from "./commands/handlers.js";
import "./constants.js";
import { BaseEventHandlers } from "./events/handlers.js";
import { BaseResponderHandlers } from "./responders/handlers.js";
import { validateLogsConfig } from "#functions";
import { readdir } from "node:fs/promises";
import { join, extname, basename } from "node:path";
export async function bootstrap(options) {
    const { meta, modules, beforeLoad, loadLogs = true, ...clientOptions } = options;
    const client = new Client({ ...clientOptions,
        intents: options.intents ?? CustomItents.All,
        partials: options.partials ?? CustomPartials.All,
        failIfNotExists: options.failIfNotExists ?? false,
        // Otimizações para alta demanda
        sweepers: {
            messages: { lifetime: 300, interval: 180 },
            threads: { lifetime: 900, interval: 300 }
        },
        makeCache: Options.cacheWithLimits({
            // Reduzir caches para grandes comunidades
            MessageManager: 100,
            ReactionManager: 0,
            ThreadManager: 50,
            GuildMemberManager: 5000,
            PresenceManager: 0,
            VoiceStateManager: 1000,
            StageInstanceManager: 0,
            AutoModerationRuleManager: 0
        })
    });
    const app = Constatic.getInstance();
    client.once("clientReady", async (client) => {
        registerErrorHandlers(client);
        await client.guilds
            .fetch()
            .catch(() => null);
        console.log(ck.green(`● ${ck.greenBright.underline(client.user.username)} online ✓`));
        await BaseCommandHandlers.register(client);
        // Health check de logs por guild: garante configuração isolada
        try {
            client.guilds.cache.forEach(g => {
                void validateLogsConfig(g);
            });
        }
        catch {
            // silencioso
        }
        await Promise.all(Array.from(app.events.getEvents("clientReady").values())
            .map(data => BaseEventHandlers.handler(data, [client])));
    });
    client.on("interactionCreate", async (interaction) => {
        if (interaction.isAutocomplete()) {
            await BaseCommandHandlers.autocomplete(interaction);
            return;
        }
        if (interaction.isCommand()) {
            await BaseCommandHandlers.command(interaction);
            return;
        }
        await BaseResponderHandlers.handler(interaction);
    });
    if (beforeLoad) {
        await beforeLoad(client);
    }
    await loadModules(meta.dirname, modules);
    if (loadLogs)
        app.printLoadLogs();
    console.log();
    console.log(`${ck.hex("#5865F2")("◌ discord.js")} ${ck.dim(djsVersion)}`, "|", runtimeDisplay);
    BaseEventHandlers.register(client);
    client.login(env.BOT_TOKEN);
    return { client };
}
async function loadModules(workdir, modules = []) {
    const root = join(workdir, "./discord");
    const exts = new Set([".js", ".ts", ".jsx", ".tsx"]);
    const collected = [];
    async function walk(dir) {
        const entries = await readdir(dir, { withFileTypes: true });
        for (const entry of entries) {
            const full = join(dir, entry.name);
            // Excluir base
            if (full.startsWith(join(root, "base")))
                continue;
            if (entry.isDirectory()) {
                await walk(full);
            }
            else {
                const ext = extname(entry.name);
                if (!exts.has(ext))
                    continue;
                // Excluir index.* na pasta discord
                if (basename(full).startsWith("index."))
                    continue;
                collected.push(full);
            }
        }
    }
    try {
        await walk(root);
    }
    catch { }
    // Importar módulos adicionais explícitos
    for (const m of modules) {
        collected.push(join(workdir, m));
    }
    await Promise.all(collected.map(fullPath => import(`file://${fullPath}`)));
}
function registerErrorHandlers(client) {
    const errorHandler = client
        ? (err) => baseErrorHandler(err, client)
        : baseErrorHandler;
    if (client) {
        process.removeListener("uncaughtException", baseErrorHandler);
        process.removeListener("unhandledRejection", baseErrorHandler);
    }
    process.on("uncaughtException", errorHandler);
    process.on("unhandledRejection", errorHandler);
}
registerErrorHandlers();
