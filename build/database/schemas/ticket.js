import { Schema } from "mongoose";
export const ticketSchema = new Schema({
    guildId: { type: String, index: true },
    threadId: { type: String },
    name: { type: String },
    functionName: { type: String },
    openerId: { type: String },
    messages: [
        {
            authorTag: String,
            authorId: String,
            content: String,
            timestamp: Date,
        },
    ],
    createdAt: { type: Date, default: () => new Date() },
    closedAt: { type: Date },
}, {
    statics: {
        async createLog(data) {
            return await this.create(data);
        },
    },
});
