import { ApplicationCommandOptionType, ApplicationCommandType } from "discord.js";
import { Constatic } from "./app.js";
import { env } from "#env";
export function setupCreators(options = {}) {
    const app = Constatic.getInstance();
    app.config.commands = { ...options.commands };
    // Se não foi fornecido middleware, registrar um middleware padrão de cooldown
    // global por usuário para evitar abuso e riscos de rate-limit.
    if (!app.config.commands.middleware) {
        const cooldownMs = options.commands?.cooldownMs ?? 5000; // 5s padrão global
        const lastUse = new Map();
        app.config.commands.middleware = async (interaction, block) => {
            try {
                if (!interaction.isChatInputCommand())
                    return;
                const key = `${interaction.user.id}`; // global por usuário
                const now = Date.now();
                const last = lastUse.get(key) || 0;
                if (now - last < cooldownMs) {
                    const remain = Math.ceil((cooldownMs - (now - last)) / 1000);
                    await interaction.reply({ content: `Aguarde ${remain}s antes de usar comandos novamente.`, ephemeral: true }).catch(() => { });
                    block();
                    return;
                }
                lastUse.set(key, now);
            }
            catch (e) {
                // silenciar erros do middleware para não bloquear o bot
                return;
            }
        };
    }
    if (env.GUILD_ID) {
        (app.config.commands.guilds ??= []).push(env.GUILD_ID);
    }
    app.config.responders = { ...options.responders };
    app.config.events = { ...options.events };
    const defaultPerms = options.commands?.defaultMemberPermissions;
    return {
        createCommand: function (data) {
            if (defaultPerms) {
                data.defaultMemberPermissions ??= defaultPerms;
            }
            const resolved = app.commands.set(data);
            app.commands.addLog(resolved);
            if (resolved.type !== ApplicationCommandType.ChatInput) {
                return resolved;
            }
            const commandName = resolved.name;
            const createSubcommand = (group) => {
                return function (data) {
                    app.commands.addModule(commandName, {
                        ...data, group,
                        type: ApplicationCommandOptionType.Subcommand,
                    });
                };
            };
            return Object.assign(data, { ...resolved,
                group(data) {
                    app.commands.addModule(commandName, { ...data,
                        type: ApplicationCommandOptionType.SubcommandGroup,
                    });
                    return { subcommand: createSubcommand(data.name) };
                },
                subcommand: createSubcommand()
            });
        },
        createEvent: function (data) {
            const resolved = { ...data,
                once: data.event === "ready"
                    ? true : data.once
            };
            app.events.addLogs(resolved);
            return app.events.add(resolved);
        },
        createResponder: function (data) {
            app.responders.addLogs(data);
            return app.responders.add(data);
        },
    };
}
