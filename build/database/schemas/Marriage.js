// src/database/models/Marriage.ts
import { Schema, model } from "mongoose";
const marriageSchema = new Schema({
    guildId: { type: String, required: true },
    userId: { type: String, required: true },
    partnerId: { type: String, required: true },
    since: { type: Date, default: Date.now }
});
export const Marriage = model("Marriage", marriageSchema);
