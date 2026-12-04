import { Router } from "express";
import mongoose from "mongoose";
import { Category } from "../models/Category.js";
import { Product } from "../models/Product.js";
const catalogueRouter = Router();
const defaultPageSize = 12;
const maximumPageSize = 48;
const sortOptions = {
    newest: { createdAt: -1, _id: -1 },
    "price-asc": { price: 1, _id: 1 },
    "price-desc": { price: -1, _id: -1 },
    "name-asc": { name: 1, _id: 1 },
    "name-desc": { name: -1, _id: -1 },
};
function getQueryString(value) {
    return typeof value === "string" ? value.trim() : undefined;
}
function parsePositiveInteger(value, fallback) {
    if (value === undefined) {
        return fallback;
    }
    if (!/^[1-9]\d*$/.test(value)) {
        return null;
    }
    const parsed = Number(value);
    return Number.isSafeInteger(parsed) ? parsed : null;
}
function escapeRegex(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
catalogueRouter.get("/categories", async (_request, response) => {
    const categories = await Category.find()
        .sort({ name: 1 })
        .select("name slug description image")
        .lean();
    response.json({ categories });
});
catalogueRouter.get("/products", async (request, response) => {
    const page = parsePositiveInteger(getQueryString(request.query.page), 1);
    const requestedLimit = parsePositiveInteger(getQueryString(request.query.limit), defaultPageSize);
    if (page === null || requestedLimit === null) {
        response.status(400).json({
            error: "page and limit must be positive integers.",
        });
        return;
    }
    if (requestedLimit > maximumPageSize) {
        response.status(400).json({
            error: `limit cannot exceed ${maximumPageSize}.`,
        });
        return;
    }
    const search = getQueryString(request.query.search);
    if (search && search.length > 100) {
        response.status(400).json({ error: "search cannot exceed 100 characters." });
        return;
    }
    const sort = getQueryString(request.query.sort) ?? "newest";
    if (!Object.hasOwn(sortOptions, sort)) {
        response.status(400).json({
            error: `sort must be one of: ${Object.keys(sortOptions).join(", ")}.`,
        });
        return;
    }
    const filter = {};
    const categorySlug = getQueryString(request.query.category);
    if (categorySlug) {
        const category = await Category.findOne({ slug: categorySlug })
            .select("_id")
            .lean();
        if (!category) {
            response.json({
                products: [],
                pagination: {
                    page,
                    limit: requestedLimit,
                    total: 0,
                    totalPages: 0,
                },
            });
            return;
        }
        filter.category = category._id;
    }
    if (search) {
        const expression = new RegExp(escapeRegex(search), "i");
        filter.$or = [{ name: expression }, { description: expression }];
    }
    const [products, total] = await Promise.all([
        Product.find(filter)
            .sort(sortOptions[sort])
            .skip((page - 1) * requestedLimit)
            .limit(requestedLimit)
            .populate({ path: "category", select: "name slug" })
            .lean(),
        Product.countDocuments(filter),
    ]);
    response.json({
        products,
        pagination: {
            page,
            limit: requestedLimit,
            total,
            totalPages: Math.ceil(total / requestedLimit),
        },
    });
});
catalogueRouter.get("/products/:id", async (request, response) => {
    const { id } = request.params;
    if (!mongoose.isValidObjectId(id)) {
        response.status(400).json({ error: "Product id is invalid." });
        return;
    }
    const product = await Product.findById(id)
        .populate({ path: "category", select: "name slug" })
        .lean();
    if (!product) {
        response.status(404).json({ error: "Product not found." });
        return;
    }
    response.json({ product });
});
export default catalogueRouter;
