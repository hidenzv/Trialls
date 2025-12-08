import { Schema } from "mongoose";
import { t } from "../utils.js";
export const guildSchema = new Schema({
    id: t.string,
    ticketsCounter: { type: Number, default: 0 },
    prefix: String,
    channels: {
        logs: String,
        general: String,
    },
    defense: {
        allowedUsers: { type: [String], default: [] }
    }
}, {
    statics: {
        async get(id) {
            return await this.findOne({ id }) ?? this.create({ id });
        }
    }
});
