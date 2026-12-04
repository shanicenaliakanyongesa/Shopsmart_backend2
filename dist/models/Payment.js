import mongoose, { Schema } from "mongoose";
const paymentSchema = new Schema({
    order: { type: Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    customer: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    reference: { type: String, required: true, unique: true, maxlength: 100 },
    amountMinor: { type: Number, required: true, min: 1 },
    currency: { type: String, enum: ["KES"], required: true },
    status: {
        type: String,
        enum: ["initializing", "pending", "succeeded", "failed", "abandoned"],
        required: true,
        default: "initializing",
    },
    authorizationUrl: { type: String, default: "" },
    accessCode: { type: String, default: "" },
    providerTransactionId: { type: String, maxlength: 40 },
    paidAt: { type: Date },
    needsRefund: { type: Boolean, default: false },
}, { timestamps: true });
paymentSchema.index({ order: 1, createdAt: -1 });
paymentSchema.index({ customer: 1, reference: 1 });
export const Payment = mongoose.models.Payment ??
    mongoose.model("Payment", paymentSchema);
