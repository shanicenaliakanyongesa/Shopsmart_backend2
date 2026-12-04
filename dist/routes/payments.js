import { randomBytes } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth.js";
import { Order } from "../models/Order.js";
import { Payment } from "../models/Payment.js";
import { Product } from "../models/Product.js";
import { User } from "../models/User.js";
import { amountToSubunit, assertVerifiedPaystackTransaction, getPaystackConfig, initializePaystackTransaction, verifyPaystackTransaction, verifyPaystackWebhookSignature, } from "../payments/paystack.js";
import { HttpError } from "../utils/HttpError.js";
const paymentsRouter = Router();
paymentsRouter.use(requireAuth);
function readReference(value) {
    if (typeof value !== "string" ||
        value.length < 8 ||
        value.length > 100 ||
        !/^[A-Za-z0-9._=-]+$/.test(value)) {
        throw new HttpError(400, "A valid Paystack transaction reference is required.");
    }
    return value;
}
function mapTransactionStatus(status) {
    if (status === "success")
        return "succeeded";
    if (status === "failed")
        return "failed";
    if (status === "abandoned")
        return "abandoned";
    return "pending";
}
function statusToOrderStatus(status) {
    if (status === "failed" || status === "abandoned") {
        return "payment_failed";
    }
    if (status === "succeeded")
        return "processing";
    return "pending_payment";
}
async function applyVerifiedTransaction(reference, transaction) {
    const session = await mongoose.startSession();
    let outcome;
    try {
        await session.withTransaction(async () => {
            const payment = await Payment.findOne({ reference }).session(session);
            if (!payment) {
                throw new HttpError(404, "Payment record not found.");
            }
            const order = await Order.findById(payment.order).session(session);
            if (!order) {
                throw new HttpError(404, "Order not found.");
            }
            const status = mapTransactionStatus(transaction.status);
            if (payment.status === "succeeded") {
                outcome = {
                    status: payment.status,
                    orderId: String(order._id),
                    orderNumber: order.orderNumber,
                    needsRefund: payment.needsRefund,
                };
                return;
            }
            if (status === "succeeded") {
                if (order.paymentStatus === "succeeded") {
                    payment.status = "succeeded";
                    payment.needsRefund = order.paymentReference !== reference;
                    payment.providerTransactionId = String(transaction.id);
                    payment.paidAt = transaction.paid_at
                        ? new Date(transaction.paid_at)
                        : new Date();
                    await payment.save({ session });
                    outcome = {
                        status: payment.status,
                        orderId: String(order._id),
                        orderNumber: order.orderNumber,
                        needsRefund: payment.needsRefund,
                    };
                    return;
                }
                if (order.status === "cancelled") {
                    payment.status = "succeeded";
                    payment.needsRefund = true;
                    payment.providerTransactionId = String(transaction.id);
                    payment.paidAt = transaction.paid_at
                        ? new Date(transaction.paid_at)
                        : new Date();
                    order.paymentStatus = "succeeded";
                    order.paymentReference = reference;
                    if (order.activePaymentReference === reference) {
                        order.activePaymentReference = undefined;
                    }
                    await Promise.all([
                        payment.save({ session }),
                        order.save({ session }),
                    ]);
                    outcome = {
                        status: payment.status,
                        orderId: String(order._id),
                        orderNumber: order.orderNumber,
                        needsRefund: true,
                    };
                    return;
                }
                for (const item of order.items) {
                    const updatedProduct = await Product.findOneAndUpdate({
                        _id: item.product,
                        stockQuantity: { $gte: item.quantity },
                    }, { $inc: { stockQuantity: -item.quantity } }, { new: true, session });
                    if (!updatedProduct) {
                        throw new HttpError(409, `Not enough stock remains for ${item.name}. Contact ShopSmart support.`);
                    }
                }
                await User.updateOne({ _id: order.customer }, {
                    $pull: {
                        cart: { product: { $in: order.items.map((item) => item.product) } },
                    },
                }, { session });
                payment.status = "succeeded";
                payment.providerTransactionId = String(transaction.id);
                payment.paidAt = transaction.paid_at
                    ? new Date(transaction.paid_at)
                    : new Date();
                payment.needsRefund = false;
                order.paymentStatus = "succeeded";
                order.status = "processing";
                order.paymentReference = reference;
                if (order.activePaymentReference === reference) {
                    order.activePaymentReference = undefined;
                }
                await Promise.all([
                    payment.save({ session }),
                    order.save({ session }),
                ]);
            }
            else {
                payment.status = status;
                if (order.paymentStatus !== "succeeded" &&
                    (!order.activePaymentReference ||
                        order.activePaymentReference === reference)) {
                    order.paymentStatus = status;
                    order.status = statusToOrderStatus(status);
                    if (order.activePaymentReference === reference) {
                        order.activePaymentReference = undefined;
                    }
                }
                await Promise.all([
                    payment.save({ session }),
                    order.save({ session }),
                ]);
            }
            outcome = {
                status: payment.status,
                orderId: String(order._id),
                orderNumber: order.orderNumber,
                needsRefund: payment.needsRefund,
            };
        });
    }
    finally {
        await session.endSession();
    }
    if (!outcome) {
        throw new HttpError(500, "Could not record the Paystack payment result.");
    }
    return outcome;
}
async function verifyAndApplyPayment(reference, customerId) {
    const payment = await Payment.findOne({
        reference,
        customer: customerId,
    }).lean();
    if (!payment) {
        throw new HttpError(404, "Payment record not found.");
    }
    const customer = await User.findById(customerId).select("email").lean();
    if (!customer) {
        throw new HttpError(401, "Authentication required.");
    }
    const transaction = await verifyPaystackTransaction(reference);
    assertVerifiedPaystackTransaction(transaction, payment, customer.email);
    return applyVerifiedTransaction(reference, transaction);
}
paymentsRouter.post("/initialize", async (request, response) => {
    getPaystackConfig();
    const orderId = request.body?.orderId;
    if (typeof orderId !== "string" || !mongoose.isValidObjectId(orderId)) {
        throw new HttpError(400, "Order id is invalid.");
    }
    const user = await User.findById(request.auth.userId).select("email").lean();
    if (!user) {
        throw new HttpError(401, "Authentication required.");
    }
    const order = await Order.findOne({
        _id: orderId,
        customer: request.auth.userId,
    });
    if (!order) {
        throw new HttpError(404, "Order not found.");
    }
    if (order.paymentStatus === "succeeded") {
        throw new HttpError(409, "This order has already been paid.");
    }
    if (order.status === "cancelled") {
        throw new HttpError(409, "This order has been cancelled.");
    }
    if (order.activePaymentReference) {
        const activePayment = await Payment.findOne({
            reference: order.activePaymentReference,
            customer: request.auth.userId,
        });
        if (activePayment?.status === "pending" &&
            activePayment.authorizationUrl) {
            response.json({
                reference: activePayment.reference,
                authorizationUrl: activePayment.authorizationUrl,
            });
            return;
        }
        const initializationAge = activePayment?.createdAt
            ? Date.now() - activePayment.createdAt.getTime()
            : Number.POSITIVE_INFINITY;
        if (activePayment?.status === "initializing" && initializationAge < 60000) {
            throw new HttpError(409, "Payment initialization is still in progress.");
        }
        if (activePayment) {
            activePayment.status = "failed";
            await activePayment.save();
        }
        order.activePaymentReference = undefined;
        order.paymentStatus = "failed";
        order.status = "payment_failed";
        await order.save();
    }
    const amountMinor = amountToSubunit(order.total);
    const reference = `shopsmart-${randomBytes(16).toString("hex")}`;
    const session = await mongoose.startSession();
    let paymentId;
    try {
        await session.withTransaction(async () => {
            const currentOrder = await Order.findOne({
                _id: order._id,
                customer: request.auth.userId,
                paymentStatus: { $ne: "succeeded" },
                status: { $ne: "cancelled" },
                activePaymentReference: { $in: [null, ""] },
            }).session(session);
            if (!currentOrder) {
                throw new HttpError(409, "Another payment attempt is already active.");
            }
            const [payment] = await Payment.create([
                {
                    order: currentOrder._id,
                    customer: currentOrder.customer,
                    reference,
                    amountMinor,
                    currency: "KES",
                    status: "initializing",
                },
            ], { session });
            currentOrder.paymentReference = reference;
            currentOrder.activePaymentReference = reference;
            currentOrder.paymentStatus = "pending";
            currentOrder.status = "pending_payment";
            await currentOrder.save({ session });
            paymentId = String(payment._id);
        });
    }
    finally {
        await session.endSession();
    }
    if (!paymentId) {
        const currentOrder = await Order.findById(order._id).lean();
        const currentPayment = currentOrder?.activePaymentReference
            ? await Payment.findOne({
                reference: currentOrder.activePaymentReference,
            }).lean()
            : null;
        if (currentPayment?.authorizationUrl) {
            response.json({
                reference: currentPayment.reference,
                authorizationUrl: currentPayment.authorizationUrl,
            });
            return;
        }
        throw new HttpError(409, "Another payment attempt is already active.");
    }
    try {
        const checkout = await initializePaystackTransaction({
            email: user.email,
            amountMinor,
            reference,
            orderId: String(order._id),
            orderNumber: order.orderNumber,
        });
        await Payment.updateOne({ _id: paymentId, status: "initializing" }, {
            $set: {
                status: "pending",
                authorizationUrl: checkout.authorizationUrl,
                accessCode: checkout.accessCode,
            },
        });
        response.status(201).json({
            reference,
            authorizationUrl: checkout.authorizationUrl,
        });
    }
    catch (error) {
        await Promise.all([
            Payment.updateOne({ _id: paymentId, status: "initializing" }, { $set: { status: "failed" } }),
            Order.updateOne({ _id: order._id, activePaymentReference: reference }, {
                $set: { status: "payment_failed", paymentStatus: "failed" },
                $unset: { activePaymentReference: "" },
            }),
        ]);
        throw error;
    }
});
paymentsRouter.post("/verify", async (request, response) => {
    const reference = readReference(request.body?.reference);
    const result = await verifyAndApplyPayment(reference, request.auth.userId);
    response.json(result);
});
export const paystackWebhookHandler = async (request, response) => {
    const secretKey = getPaystackConfig().secretKey;
    const rawBody = request.body;
    const signature = request.get("Paystack-Signature");
    const legacySignature = request.get("x-paystack-signature");
    if (!verifyPaystackWebhookSignature(rawBody, signature, legacySignature, process.env.PAYSTACK_WEBHOOK_SECRET, secretKey)) {
        throw new HttpError(401, "Invalid Paystack webhook signature.");
    }
    let event;
    try {
        event = JSON.parse(rawBody.toString("utf8"));
    }
    catch {
        throw new HttpError(400, "Invalid Paystack webhook payload.");
    }
    if (event.event !== "charge.success" &&
        event.event !== "charge.failed" &&
        event.event !== "charge.abandoned") {
        response.sendStatus(200);
        return;
    }
    const reference = event.data?.reference;
    if (typeof reference !== "string") {
        response.sendStatus(200);
        return;
    }
    const payment = await Payment.findOne({ reference }).lean();
    if (!payment) {
        response.sendStatus(200);
        return;
    }
    const customer = await User.findById(payment.customer).select("email").lean();
    if (!customer) {
        throw new HttpError(404, "Payment customer not found.");
    }
    const transaction = await verifyPaystackTransaction(reference);
    assertVerifiedPaystackTransaction(transaction, payment, customer.email);
    await applyVerifiedTransaction(reference, transaction);
    response.sendStatus(200);
};
export default paymentsRouter;
