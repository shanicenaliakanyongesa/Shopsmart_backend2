import mongoose, { Schema } from "mongoose";
const cartLineSchema = new Schema({
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    quantity: { type: Number, required: true, min: 1 },
}, { _id: false });
const userSchema = new Schema({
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
}, { timestamps: true });
export const User = mongoose.models.User ??
    mongoose.model("User", userSchema);
