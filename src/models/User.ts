import mongoose, { Schema, Types, type Model } from "mongoose";

export type UserRole = "customer" | "admin";

export interface CartLineRecord {
  product: Types.ObjectId;
  quantity: number;
}

export interface UserRecord {
  name: string;
  email: string;
  phone: string;
  passwordHash: string;
  role: UserRole;
  cart: CartLineRecord[];
}

const cartLineSchema = new Schema<CartLineRecord>(
  {
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    quantity: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const userSchema = new Schema<UserRecord>(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    email: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
      maxlength: 254,
    },
    phone: { type: String, trim: true, default: "", maxlength: 32 },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ["customer", "admin"], default: "customer" },
    cart: { type: [cartLineSchema], default: [] },
  },
  { timestamps: true },
);

export const User =
  (mongoose.models.User as Model<UserRecord> | undefined) ??
  mongoose.model<UserRecord>("User", userSchema);
