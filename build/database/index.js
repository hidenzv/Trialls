import { env } from "#env";
import chalk from "chalk";
import mongoose, { model } from "mongoose";
import { guildSchema } from "./schemas/guild.js";
import { memberSchema } from "./schemas/member.js";
import { ticketSchema } from "./schemas/ticket.js";
export let mongoEnabled = false;
let _db = {};
if (env.MONGO_URI) {
    try {
        console.log(chalk.blue("Connecting to MongoDB..."));
        await mongoose.connect(env.MONGO_URI, {
            dbName: env.DATABASE_NAME || "database"
        });
        console.log(chalk.green("MongoDB connected"));
        mongoEnabled = true;
        _db = {
            guilds: model("guild", guildSchema, "guilds"),
            members: model("member", memberSchema, "members"),
            tickets: model("ticket", ticketSchema, "tickets")
        };
    }
    catch (err) {
        console.error("[mongo] connection error:", err);
        console.warn("[mongo] Continuing without MongoDB. Some features will be limited.");
        mongoEnabled = false;
    }
}
else {
    console.warn("[mongo] MONGO_URI not set. Running without MongoDB. Some features will be limited.");
}
export const db = _db;
// Re-export service functions
export { getOrCreateGuild, setGuildLogChannel } from "./service.js";
