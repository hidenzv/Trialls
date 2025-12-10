import { Schema } from "mongoose";
import { t } from "../utils.js";
export const guildSchema = new Schema({
    id: t.string,
    ticketsCounter: { type: Number, default: 0 },
    prefix: String,
    // allow dynamic channel keys (logs, editado, apagado, etc.)
    channels: { type: Schema.Types.Mixed, default: {} },
    // defense can have different nested keys depending on configuration
    defense: { type: Schema.Types.Mixed, default: {} }
}, {
    statics: {
        async get(id) {
            return await this.findOne({ id }) ?? this.create({ id });
        }
    }
});
