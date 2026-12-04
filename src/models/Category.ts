import mongoose, { Schema, type Model } from "mongoose";

export interface CategoryRecord {
  name: string;
  slug: string;
  description: string;
  image: string;
}

const categorySchema = new Schema<CategoryRecord>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
    description: { type: String, required: true, trim: true },
    image: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);

export const Category =
  (mongoose.models.Category as Model<CategoryRecord> | undefined) ??
  mongoose.model<CategoryRecord>("Category", categorySchema);
