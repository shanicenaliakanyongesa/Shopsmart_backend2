import mongoose, { Schema } from "mongoose";
const categorySchema = new Schema({
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
    description: { type: String, required: true, trim: true },
    image: { type: String, required: true, trim: true },
}, { timestamps: true });
export const Category = mongoose.models.Category ??
    mongoose.model("Category", categorySchema);
