import { AttachmentBuilder } from 'discord.js';
import path from 'path';
import fs from 'fs';
// Wrapper simples para retries em caso de rate-limit
export async function safeDiscordCall(fn, retries = 3) {
    let attempt = 0;
    while (true) {
        try {
            return await fn();
        }
        catch (e) {
            attempt++;
            const status = e?.status || e?.code || e?.httpStatus || null;
            if ((status === 429 || status === '429') && attempt <= retries) {
                const delay = Math.pow(2, attempt) * 500 + Math.floor(Math.random() * 200);
                await new Promise((r) => setTimeout(r, delay));
                continue;
            }
            throw e;
        }
    }
}
export async function safeSend(channel, payload) {
    try {
        return await safeDiscordCall(() => channel.send(payload));
    }
    catch (e) {
        return null;
    }
}
export async function safeFetchMessage(channel, id) {
    try {
        return await safeDiscordCall(() => channel.messages.fetch(id));
    }
    catch (e) {
        return null;
    }
}
export async function safeFetchThreads(channel, options = {}) {
    try {
        return await safeDiscordCall(() => channel.threads.fetch(options));
    }
    catch (e) {
        return null;
    }
}
export async function safeCreateThread(channel, options) {
    try {
        return await safeDiscordCall(() => channel.threads.create(options));
    }
    catch (e) {
        return null;
    }
}
export async function safeAddMember(thread, memberId) {
    try {
        return await safeDiscordCall(() => thread.members.add(memberId));
    }
    catch (e) {
        return null;
    }
}
export async function safeFetchMessages(channel, options) {
    try {
        return await safeDiscordCall(() => channel.messages.fetch(options));
    }
    catch (e) {
        return null;
    }
}
export async function safeArchiveThread(thread) {
    try {
        return await safeDiscordCall(() => thread.setArchived(true));
    }
    catch (e) {
        return null;
    }
}
export function hasChannelPermissions(channel, perms) {
    try {
        const me = channel?.guild?.members?.me;
        if (!me)
            return false;
        const p = channel.permissionsFor?.(me);
        if (!p)
            return false;
        if (Array.isArray(perms))
            return p.has(perms);
        return p.has(perms);
    }
    catch (e) {
        return false;
    }
}
// Safe wrapper for interaction replies/followUps. Returns the message when possible, or null on failure.
export async function safeInteractionReply(interaction, options) {
    try {
        if (!interaction || typeof interaction !== 'object')
            return null;
        // Normalize options and auto-attach `config.webp` when embeds reference it.
        let payload = options;
        try {
            // only handle object payloads
            if (options && typeof options === 'object') {
                payload = { ...options };
                // collect files (keep existing)
                const files = Array.isArray(options.files) ? [...options.files] : [];
                const embeds = options.embeds || [];
                if (Array.isArray(embeds) && embeds.length) {
                    for (let i = 0; i < embeds.length; i++) {
                        try {
                            const e = embeds[i];
                            const author = e?.author || (e.data && e.data.author) || null;
                            const icon = author?.iconURL || author?.icon_url || null;
                            if (typeof icon === 'string' && icon.includes('config.webp')) {
                                // try to find the local file in build/src/discord/images or discord/images
                                const candidates = [
                                    path.join(process.cwd(), 'build', 'discord', 'images', 'config.webp'),
                                    path.join(process.cwd(), 'src', 'discord', 'images', 'config.webp'),
                                    path.join(process.cwd(), 'discord', 'images', 'config.webp')
                                ];
                                let found = null;
                                for (const c of candidates) {
                                    try {
                                        if (fs.existsSync(c)) {
                                            found = c;
                                            break;
                                        }
                                    }
                                    catch (e) { }
                                }
                                if (found) {
                                    // mutate embed author icon to use attachment://
                                    const attName = path.basename(found);
                                    if (e.author)
                                        e.author.iconURL = `attachment://${attName}`;
                                    else if (e.data && e.data.author)
                                        e.data.author.iconURL = `attachment://${attName}`;
                                    // add file attachment
                                    try {
                                        files.push(new AttachmentBuilder(found));
                                    }
                                    catch (e) { }
                                }
                            }
                        }
                        catch (e) { }
                    }
                }
                if (files.length)
                    payload.files = files;
            }
        }
        catch (e) { }
        if (!interaction.replied && !interaction.deferred) {
            return await interaction.reply(payload);
        }
        return await interaction.followUp(payload);
    }
    catch (e) {
        try {
            // fallback: try to send directly to the channel
            if (interaction?.channel?.send) {
                const payload2 = typeof options === 'string' ? { content: options } : options;
                return await safeSend(interaction.channel, payload2);
            }
        }
        catch (e) { }
        return null;
    }
}
//hide 
