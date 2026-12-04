import { Router } from "express";
import mongoose from "mongoose";
import { requireAuth } from "../middleware/auth.js";
import { Product } from "../models/Product.js";
import { User } from "../models/User.js";
import { HttpError } from "../utils/HttpError.js";
const cartRouter = Router();
cartRouter.use(requireAuth);
function readProductId(value) {
    if (typeof value !== "string" || !mongoose.isValidObjectId(value)) {
        throw new HttpError(400, "A valid product id is required.");
    }
    return value;
}
function readQuantity(value, fallback) {
    if (value === undefined && fallback !== undefined) {
        return fallback;
    }
    if (typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 1 ||
        value > 99) {
        throw new HttpError(400, "Quantity must be a whole number between 1 and 99.");
    }
    return value;
}
async function getCart(userId) {
    const user = await User.findById(userId).select("cart").lean();
    if (!user) {
        throw new HttpError(401, "Authentication required.");
    }
    const productIds = user.cart.map((line) => line.product);
    const products = await Product.find({ _id: { $in: productIds } })
        .populate({ path: "category", select: "name slug" })
        .lean();
    const productsById = new Map(products.map((product) => [String(product._id), product]));
    const items = user.cart.flatMap((line) => {
        const product = productsById.get(String(line.product));
        if (!product) {
            return [];
        }
        return [
            {
                productId: String(product._id),
                name: product.name,
                slug: product.slug,
                image: product.image,
                price: product.price,
                stockQuantity: product.stockQuantity,
                category: product.category,
                quantity: line.quantity,
                lineTotal: product.price * line.quantity,
            },
        ];
    });
    const subtotal = items.reduce((total, item) => total + item.lineTotal, 0);
    return {
        items,
        subtotal,
        itemCount: items.reduce((total, item) => total + item.quantity, 0),
    };
}
cartRouter.get("/", async (request, response) => {
    response.json(await getCart(request.auth.userId));
});
cartRouter.post("/items", async (request, response) => {
    const productId = readProductId(request.body?.productId);
    const quantity = readQuantity(request.body?.quantity, 1);
    const product = await Product.findById(productId).select("stockQuantity");
    if (!product) {
        throw new HttpError(404, "Product not found.");
    }
    const user = await User.findById(request.auth.userId);
    if (!user) {
        throw new HttpError(401, "Authentication required.");
    }
    const existing = user.cart.find((line) => String(line.product) === productId);
    const nextQuantity = (existing?.quantity ?? 0) + quantity;
    if (nextQuantity > product.stockQuantity) {
        throw new HttpError(409, "Requested quantity exceeds available stock.");
    }
    if (existing) {
        existing.quantity = nextQuantity;
    }
    else {
        user.cart.push({ product: product._id, quantity });
    }
    await user.save();
    response.status(200).json(await getCart(request.auth.userId));
});
cartRouter.patch("/items/:productId", async (request, response) => {
    const productId = readProductId(request.params.productId);
    const quantity = readQuantity(request.body?.quantity);
    const [product, user] = await Promise.all([
        Product.findById(productId).select("stockQuantity"),
        User.findById(request.auth.userId),
    ]);
    if (!product) {
        throw new HttpError(404, "Product not found.");
    }
    if (!user) {
        throw new HttpError(401, "Authentication required.");
    }
    if (quantity > product.stockQuantity) {
        throw new HttpError(409, "Requested quantity exceeds available stock.");
    }
    const existing = user.cart.find((line) => String(line.product) === productId);
    if (!existing) {
        throw new HttpError(404, "Product is not in the cart.");
    }
    existing.quantity = quantity;
    await user.save();
    response.json(await getCart(request.auth.userId));
});
cartRouter.delete("/items/:productId", async (request, response) => {
    const productId = readProductId(request.params.productId);
    const user = await User.findById(request.auth.userId);
    if (!user) {
        throw new HttpError(401, "Authentication required.");
    }
    const originalCount = user.cart.length;
    user.cart = user.cart.filter((line) => String(line.product) !== productId);
    if (user.cart.length === originalCount) {
        throw new HttpError(404, "Product is not in the cart.");
    }
    await user.save();
    response.json(await getCart(request.auth.userId));
});
export default cartRouter;
