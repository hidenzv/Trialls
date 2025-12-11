import { Schema } from "mongoose";
import { t } from "../utils.js";
export const memberSchema = new Schema({
    id: t.string,
    guildId: t.string,
    wallet: {
        coins: { type: Number, default: 0 },
    }
}, {
    statics: {
        async get(member) {
            const query = { id: member.id, guildId: member.guild.id };
            return await this.findOne(query) ?? this.create(query);
        }
    }
});

// compound index for member lookups by id + guildId
memberSchema.index({ id: 1, guildId: 1 }, { unique: true, background: true });
