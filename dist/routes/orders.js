import { randomBytes } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth.js";
import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { User } from "../models/User.js";
import { HttpError } from "../utils/HttpError.js";
const ordersRouter = Router();
ordersRouter.use(requireAuth);
function readText(source, key, maximum) {
    if (!source || typeof source !== "object") {
        return "";
    }
    const value = source[key];
    return typeof value === "string" ? value.trim().slice(0, maximum) : "";
}
function readDeliveryAddress(value) {
    const address = {
        fullName: readText(value, "fullName", 80),
        phone: readText(value, "phone", 32),
        street: readText(value, "street", 160),
        city: readText(value, "city", 80),
        county: readText(value, "county", 80),
        deliveryNotes: readText(value, "deliveryNotes", 300),
    };
    if (address.fullName.length < 2 ||
        address.phone.length < 7 ||
        address.street.length < 3 ||
        address.city.length < 2 ||
        address.county.length < 2) {
        throw new HttpError(400, "Complete all required delivery details.");
    }
    return address;
}
function validateOrderId(value) {
    if (!mongoose.isValidObjectId(value)) {
        throw new HttpError(400, "Order id is invalid.");
    }
    return value;
}
ordersRouter.get("/", async (request, response) => {
    const orders = await Order.find({ customer: request.auth.userId })
        .sort({ createdAt: -1 })
        .lean();
    response.json({ orders });
});
ordersRouter.post("/", async (request, response) => {
    const checkoutKey = request.get("Idempotency-Key")?.trim() ?? "";
    if (!/^[A-Za-z0-9._=-]{8,128}$/.test(checkoutKey)) {
        throw new HttpError(400, "A valid Idempotency-Key header is required.");
    }
    const existingOrder = await Order.findOne({
        customer: request.auth.userId,
        checkoutKey,
    }).lean();
    if (existingOrder) {
        response.json({ order: existingOrder });
        return;
    }
    const deliveryAddress = readDeliveryAddress(request.body?.deliveryAddress);
    const user = await User.findById(request.auth.userId).select("cart");
    if (!user) {
        throw new HttpError(401, "Authentication required.");
    }
    if (user.cart.length === 0) {
        throw new HttpError(400, "Your cart is empty.");
    }
    const products = await Product.find({
        _id: { $in: user.cart.map((line) => line.product) },
    }).lean();
    const productsById = new Map(products.map((product) => [String(product._id), product]));
    const items = user.cart.map((line) => {
        const product = productsById.get(String(line.product));
        if (!product) {
            throw new HttpError(409, "A product in your cart is no longer available.");
        }
        if (product.stockQuantity < line.quantity) {
            throw new HttpError(409, `${product.name} no longer has the requested quantity in stock.`);
        }
        return {
            product: product._id,
            name: product.name,
            image: product.image,
            unitPrice: product.price,
            quantity: line.quantity,
        };
    });
    const subtotal = items.reduce((total, item) => total + item.unitPrice * item.quantity, 0);
    try {
        const [order] = await Order.create([
            {
                orderNumber: `SS-${Date.now()}-${randomBytes(3).toString("hex").toUpperCase()}`,
                checkoutKey,
                customer: request.auth.userId,
                items,
                deliveryAddress,
                subtotal,
                shippingFee: 0,
                total: subtotal,
                status: "pending_payment",
                paymentStatus: "pending",
            },
        ]);
        response.status(201).json({ order });
    }
    catch (error) {
        if (!error ||
            typeof error !== "object" ||
            !("code" in error) ||
            error.code !== 11000) {
            throw error;
        }
        const duplicateOrder = await Order.findOne({
            customer: request.auth.userId,
            checkoutKey,
        }).lean();
        if (!duplicateOrder) {
            throw error;
        }
        response.json({ order: duplicateOrder });
    }
});
ordersRouter.get("/:id", async (request, response) => {
    const orderId = validateOrderId(request.params.id);
    const order = await Order.findOne({
        _id: orderId,
        customer: request.auth.userId,
    }).lean();
    if (!order) {
        throw new HttpError(404, "Order not found.");
    }
    response.json({ order });
});
export default ordersRouter;
