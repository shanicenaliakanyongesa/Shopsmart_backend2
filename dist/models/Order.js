import mongoose, { Schema } from "mongoose";
const orderItemSchema = new Schema({
    product: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    image: { type: String, required: true },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
}, { _id: false });
const deliveryAddressSchema = new Schema({
    fullName: { type: String, required: true, trim: true, maxlength: 80 },
    phone: { type: String, required: true, trim: true, maxlength: 32 },
    street: { type: String, required: true, trim: true, maxlength: 160 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    county: { type: String, required: true, trim: true, maxlength: 80 },
    deliveryNotes: { type: String, trim: true, default: "", maxlength: 300 },
}, { _id: false });
const orderSchema = new Schema({
    orderNumber: { type: String, required: true, unique: true },
    checkoutKey: { type: String, required: true, maxlength: 128 },
    customer: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    items: { type: [orderItemSchema], required: true },
    deliveryAddress: { type: deliveryAddressSchema, required: true },
    subtotal: { type: Number, required: true, min: 0 },
    shippingFee: { type: Number, required: true, min: 0, default: 0 },
    total: { type: Number, required: true, min: 0 },
    status: {
        type: String,
        enum: [
            "pending_payment",
            "payment_failed",
            "processing",
            "shipped",
            "delivered",
            "cancelled",
        ],
        default: "pending_payment",
    },
    paymentStatus: {
        type: String,
        enum: ["pending", "failed", "abandoned", "succeeded", "refunded"],
        default: "pending",
    },
    paymentReference: { type: String, maxlength: 100 },
    activePaymentReference: { type: String, maxlength: 100 },
}, { timestamps: true });
orderSchema.index({ customer: 1, createdAt: -1 });
orderSchema.index({ customer: 1, checkoutKey: 1 }, {
    unique: true,
    partialFilterExpression: { checkoutKey: { $type: "string" } },
});
export const Order = mongoose.models.Order ??
    mongoose.model("Order", orderSchema);
