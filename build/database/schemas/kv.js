import { Schema } from "mongoose";

export const kvSchema = new Schema({
    key: { type: String, required: true, unique: true },
    value: { type: Schema.Types.Mixed }
}, {
    statics: {
        async get(key) {
            return await this.findOne({ key }) ?? this.create({ key, value: null });
        }
    }
});
