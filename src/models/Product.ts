import {
  default as mongoose,
  Schema,
  Types,
  type Model,
} from "mongoose";

export interface ProductRecord {
  name: string;
  slug: string;
  description: string;
  price: number;
  image: string;
  category: Types.ObjectId;
  stockQuantity: number;
}

const productSchema = new Schema<ProductRecord>(
  {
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
  },
  { timestamps: true },
);

productSchema.index({ category: 1, createdAt: -1 });
productSchema.index({ category: 1, price: 1 });

export const Product =
  (mongoose.models.Product as Model<ProductRecord> | undefined) ??
  mongoose.model<ProductRecord>("Product", productSchema);
