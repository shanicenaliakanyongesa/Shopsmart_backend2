import { Router } from "express";
import mongoose from "mongoose";
import { requireAdmin, requireAuth } from "../middleware/auth.js";
import { Category } from "../models/Category.js";
import { Order } from "../models/Order.js";
import { Product } from "../models/Product.js";
import { User } from "../models/User.js";
import { HttpError } from "../utils/HttpError.js";
const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);
function bodyString(body, key, maximum) {
    const value = body && typeof body === "object"
        ? body[key]
        : undefined;
    if (typeof value !== "string") {
        throw new HttpError(400, `${key} is required.`);
    }
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > maximum) {
        throw new HttpError(400, `${key} must be between 1 and ${maximum} characters.`);
    }
    return trimmed;
}
function bodyNumber(body, key, allowZero = true) {
    const value = body && typeof body === "object"
        ? body[key]
        : undefined;
    const parsed = typeof value === "number" ? value : Number(value);
    if (!Number.isFinite(parsed) ||
        (allowZero ? parsed < 0 : parsed < 1)) {
        throw new HttpError(400, `${key} must be a valid ${allowZero ? "non-negative" : "positive"} number.`);
    }
    if (key === "stockQuantity" && !Number.isInteger(parsed)) {
        throw new HttpError(400, "stockQuantity must be a whole number.");
    }
    return parsed;
}
function bodyImage(body) {
    const image = bodyString(body, "image", 2048);
    try {
        const url = new URL(image);
        if (url.protocol !== "http:" && url.protocol !== "https:") {
            throw new Error("Unsupported protocol");
        }
    }
    catch {
        throw new HttpError(400, "image must be a valid HTTP or HTTPS URL.");
    }
    return image;
}
function makeSlug(value) {
    return value
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .trim()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
}
function readProductInput(body) {
    const categoryId = bodyString(body, "categoryId", 40);
    if (!mongoose.isValidObjectId(categoryId)) {
        throw new HttpError(400, "categoryId must be a valid category id.");
    }
    const name = bodyString(body, "name", 120);
    const description = bodyString(body, "description", 2000);
    const slugValue = body && typeof body === "object"
        ? body.slug
        : undefined;
    const slug = typeof slugValue === "string" && slugValue.trim()
        ? makeSlug(slugValue)
        : makeSlug(name);
    if (!slug) {
        throw new HttpError(400, "Product name must contain letters or numbers.");
    }
    const price = bodyNumber(body, "price");
    const stockQuantity = bodyNumber(body, "stockQuantity");
    if (!Number.isInteger(stockQuantity)) {
        throw new HttpError(400, "stockQuantity must be a whole number.");
    }
    return {
        name,
        slug,
        description,
        price,
        image: bodyImage(body),
        category: categoryId,
        stockQuantity,
    };
}
function readCategoryInput(body) {
    const name = bodyString(body, "name", 100);
    const description = bodyString(body, "description", 500);
    const slugValue = body && typeof body === "object"
        ? body.slug
        : undefined;
    const slug = typeof slugValue === "string" && slugValue.trim()
        ? makeSlug(slugValue)
        : makeSlug(name);
    if (!slug) {
        throw new HttpError(400, "Category name must contain letters or numbers.");
    }
    return { name, slug, description, image: bodyImage(body) };
}
function throwOnDuplicate(error, message) {
    if (error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === 11000) {
        throw new HttpError(409, message);
    }
    throw error;
}
function validateId(value, label) {
    if (!mongoose.isValidObjectId(value)) {
        throw new HttpError(400, `${label} id is invalid.`);
    }
    return value;
}
adminRouter.get("/stats", async (_request, response) => {
    const [products, categories, customers, orders, sales] = await Promise.all([
        Product.countDocuments(),
        Category.countDocuments(),
        User.countDocuments({ role: "customer" }),
        Order.countDocuments(),
        Order.aggregate([
            { $match: { paymentStatus: "succeeded" } },
            { $group: { _id: null, total: { $sum: "$total" } } },
        ]),
    ]);
    response.json({
        products,
        categories,
        customers,
        orders,
        sales: sales[0]?.total ?? 0,
    });
});
adminRouter.get("/products", async (_request, response) => {
    const products = await Product.find()
        .sort({ name: 1 })
        .populate({ path: "category", select: "name slug" })
        .lean();
    response.json({ products });
});
adminRouter.post("/products", async (request, response) => {
    const productInput = readProductInput(request.body);
    if (!(await Category.exists({ _id: productInput.category }))) {
        throw new HttpError(404, "Category not found.");
    }
    try {
        const product = await Product.create(productInput);
        response.status(201).json({ product });
    }
    catch (error) {
        throwOnDuplicate(error, "A product with that slug already exists.");
    }
});
adminRouter.patch("/products/:id", async (request, response) => {
    const productId = validateId(request.params.id, "Product");
    const productInput = readProductInput(request.body);
    if (!(await Category.exists({ _id: productInput.category }))) {
        throw new HttpError(404, "Category not found.");
    }
    try {
        const product = await Product.findByIdAndUpdate(productId, productInput, {
            new: true,
            runValidators: true,
        })
            .populate({ path: "category", select: "name slug" })
            .lean();
        if (!product) {
            throw new HttpError(404, "Product not found.");
        }
        response.json({ product });
    }
    catch (error) {
        throwOnDuplicate(error, "A product with that slug already exists.");
    }
});
adminRouter.delete("/products/:id", async (request, response) => {
    const productId = validateId(request.params.id, "Product");
    const [product, inCart, inOrder] = await Promise.all([
        Product.findById(productId),
        User.exists({ "cart.product": productId }),
        Order.exists({ "items.product": productId }),
    ]);
    if (!product) {
        throw new HttpError(404, "Product not found.");
    }
    if (inCart || inOrder) {
        throw new HttpError(409, "This product is referenced by a cart or order and cannot be deleted.");
    }
    await product.deleteOne();
    response.status(204).end();
});
adminRouter.get("/categories", async (_request, response) => {
    const categories = await Category.find().sort({ name: 1 }).lean();
    response.json({ categories });
});
adminRouter.post("/categories", async (request, response) => {
    try {
        const category = await Category.create(readCategoryInput(request.body));
        response.status(201).json({ category });
    }
    catch (error) {
        throwOnDuplicate(error, "A category with that slug already exists.");
    }
});
adminRouter.patch("/categories/:id", async (request, response) => {
    const categoryId = validateId(request.params.id, "Category");
    try {
        const category = await Category.findByIdAndUpdate(categoryId, readCategoryInput(request.body), { new: true, runValidators: true }).lean();
        if (!category) {
            throw new HttpError(404, "Category not found.");
        }
        response.json({ category });
    }
    catch (error) {
        throwOnDuplicate(error, "A category with that slug already exists.");
    }
});
adminRouter.delete("/categories/:id", async (request, response) => {
    const categoryId = validateId(request.params.id, "Category");
    const [category, productCount] = await Promise.all([
        Category.findById(categoryId),
        Product.countDocuments({ category: categoryId }),
    ]);
    if (!category) {
        throw new HttpError(404, "Category not found.");
    }
    if (productCount > 0) {
        throw new HttpError(409, "Move or delete its products before deleting this category.");
    }
    await category.deleteOne();
    response.status(204).end();
});
adminRouter.get("/users", async (_request, response) => {
    const users = await User.find()
        .select("_id name email phone role createdAt")
        .sort({ createdAt: -1 })
        .limit(200)
        .lean();
    response.json({ users });
});
adminRouter.patch("/users/:id/role", async (request, response) => {
    const userId = validateId(request.params.id, "User");
    const role = request.body?.role;
    if (role !== "customer" && role !== "admin") {
        throw new HttpError(400, "role must be customer or admin.");
    }
    const user = await User.findById(userId);
    if (!user) {
        throw new HttpError(404, "User not found.");
    }
    if (user.role === "admin" && role === "customer") {
        const adminCount = await User.countDocuments({ role: "admin" });
        if (adminCount <= 1) {
            throw new HttpError(409, "The last administrator cannot be demoted.");
        }
    }
    user.role = role;
    await user.save();
    response.json({
        user: {
            id: String(user._id),
            name: user.name,
            email: user.email,
            phone: user.phone,
            role: user.role,
        },
    });
});
adminRouter.get("/orders", async (_request, response) => {
    const orders = await Order.find()
        .sort({ createdAt: -1 })
        .limit(200)
        .populate({ path: "customer", select: "name email" })
        .lean();
    response.json({ orders });
});
adminRouter.patch("/orders/:id/status", async (request, response) => {
    const orderId = validateId(request.params.id, "Order");
    const nextStatus = request.body?.status;
    const supportedStatuses = [
        "processing",
        "shipped",
        "delivered",
        "cancelled",
    ];
    if (!nextStatus || !supportedStatuses.includes(nextStatus)) {
        throw new HttpError(400, "Choose a valid order status.");
    }
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            const order = await Order.findById(orderId).session(session);
            if (!order) {
                throw new HttpError(404, "Order not found.");
            }
            if (nextStatus === "cancelled" && order.activePaymentReference) {
                throw new HttpError(409, "This order has an active payment attempt and cannot be cancelled yet.");
            }
            if (order.status === nextStatus) {
                return;
            }
            if (order.status === "cancelled" ||
                order.status === "delivered" ||
                (nextStatus === "shipped" && order.status !== "processing") ||
                (nextStatus === "delivered" && order.status !== "shipped") ||
                (nextStatus === "processing" &&
                    order.paymentStatus !== "succeeded" &&
                    order.status !== "processing")) {
                throw new HttpError(409, "That order status transition is not allowed.");
            }
            if (nextStatus === "cancelled" &&
                order.status !== "pending_payment" &&
                order.status !== "payment_failed" &&
                order.status !== "processing") {
                throw new HttpError(409, "This order can no longer be cancelled.");
            }
            if (nextStatus === "cancelled" && order.paymentStatus === "succeeded") {
                for (const item of order.items) {
                    await Product.updateOne({ _id: item.product }, { $inc: { stockQuantity: item.quantity } }, { session });
                }
                order.paymentStatus = "refunded";
            }
            order.status = nextStatus;
            await order.save({ session });
        });
    }
    finally {
        await session.endSession();
    }
    const order = await Order.findById(orderId)
        .populate({ path: "customer", select: "name email" })
        .lean();
    if (!order) {
        throw new HttpError(404, "Order not found.");
    }
    response.json({ order });
});
export default adminRouter;
