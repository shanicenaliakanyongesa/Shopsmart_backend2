import { default as mongoose, Schema, } from "mongoose";
const productSchema = new Schema({
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, trim: true, lowercase: true, unique: true },
    description: { type: String, required: true, trim: true },
    price: { type: Number, required: true, min: 0 },
    image: { type: String, required: true, trim: true },
    category: {
        type: Schema.Types.ObjectId,
        ref: "Category",
        required: true,
        index: true,
    },
    stockQuantity: { type: Number, required: true, min: 0, default: 0 },
}, { timestamps: true });
productSchema.index({ category: 1, createdAt: -1 });
productSchema.index({ category: 1, price: 1 });
export const Product = mongoose.models.Product ??
    mongoose.model("Product", productSchema);
