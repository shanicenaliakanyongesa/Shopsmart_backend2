import mongoose from "mongoose";
import "../config/environment.js";
import { connectToDatabase } from "../config/database.js";
import { Category } from "../models/Category.js";
import { Product } from "../models/Product.js";
const image = (photoId) => `https://images.unsplash.com/${photoId}?auto=format&fit=crop&w=900&q=80`;
const categories = [
    {
        name: "Electronics",
        slug: "electronics",
        description: "Everyday tech and accessories.",
        image: image("photo-1498049794561-7780e7231661"),
    },
    {
        name: "Home & Living",
        slug: "home-living",
        description: "Thoughtful details for your home.",
        image: image("photo-1600210492486-724fe5c67fb0"),
    },
    {
        name: "Fashion",
        slug: "fashion",
        description: "Comfortable, considered everyday style.",
        image: image("photo-1483985988355-763728e1935b"),
    },
    {
        name: "Beauty & Care",
        slug: "beauty-care",
        description: "Simple essentials for daily care.",
        image: image("photo-1608248543803-ba4f8c70ae0b"),
    },
    {
        name: "Sports & Outdoors",
        slug: "sports-outdoors",
        description: "Gear to keep you moving.",
        image: image("photo-1517836357463-d25dfeac3438"),
    },
    {
        name: "Food & Pantry",
        slug: "food-pantry",
        description: "Small-batch favourites and pantry staples.",
        image: image("photo-1490645935967-10de6ba17061"),
    },
];
const products = [
    {
        name: "Studio Wireless Headphones",
        slug: "studio-wireless-headphones",
        description: "Comfort-fit wireless headphones with rich sound and a long-lasting battery.",
        price: 8499,
        image: image("photo-1505740420928-5e560c06d30e"),
        category: "electronics",
        stockQuantity: 18,
    },
    {
        name: "Everyday Smart Watch",
        slug: "everyday-smart-watch",
        description: "A lightweight smart watch for daily activity, notifications and sleep tracking.",
        price: 6799,
        image: image("photo-1523275335684-37898b6baf30"),
        category: "electronics",
        stockQuantity: 12,
    },
    {
        name: "Portable Bluetooth Speaker",
        slug: "portable-bluetooth-speaker",
        description: "Compact, room-filling audio with a durable splash-resistant finish.",
        price: 4299,
        image: image("photo-1608043152269-423dbba4e7e1"),
        category: "electronics",
        stockQuantity: 24,
    },
    {
        name: "Mirrorless Camera Strap",
        slug: "mirrorless-camera-strap",
        description: "A comfortable woven strap with adjustable length for everyday photography.",
        price: 1899,
        image: image("photo-1516035069371-29a1b244cc32"),
        category: "electronics",
        stockQuantity: 0,
    },
    {
        name: "Hand-thrown Ceramic Mug",
        slug: "hand-thrown-ceramic-mug",
        description: "A sturdy stoneware mug with a soft glaze, made for slow morning coffee.",
        price: 1250,
        image: image("photo-1514228742587-6b1558fcca3d"),
        category: "home-living",
        stockQuantity: 32,
    },
    {
        name: "Woven Storage Basket",
        slug: "woven-storage-basket",
        description: "A versatile handwoven basket for blankets, toys or everyday storage.",
        price: 2850,
        image: image("photo-1593085260707-5377ba37f868"),
        category: "home-living",
        stockQuantity: 14,
    },
    {
        name: "Linen Table Runner",
        slug: "linen-table-runner",
        description: "Washed natural linen that brings an easy, relaxed finish to your table.",
        price: 2200,
        image: image("photo-1600210492486-724fe5c67fb0"),
        category: "home-living",
        stockQuantity: 9,
    },
    {
        name: "Minimal Desk Lamp",
        slug: "minimal-desk-lamp",
        description: "A warm, adjustable reading lamp with a clean powder-coated metal finish.",
        price: 3990,
        image: image("photo-1507473885765-e6ed057f782c"),
        category: "home-living",
        stockQuantity: 7,
    },
    {
        name: "Classic Canvas Sneakers",
        slug: "classic-canvas-sneakers",
        description: "Everyday low-top canvas sneakers with a cushioned sole and timeless shape.",
        price: 4599,
        image: image("photo-1542291026-7eec264c27ff"),
        category: "fashion",
        stockQuantity: 16,
    },
    {
        name: "Relaxed Cotton T-Shirt",
        slug: "relaxed-cotton-t-shirt",
        description: "A breathable, mid-weight cotton tee with a relaxed unisex fit.",
        price: 1890,
        image: image("photo-1521572163474-6864f9cf17ab"),
        category: "fashion",
        stockQuantity: 28,
    },
    {
        name: "Everyday Crossbody Bag",
        slug: "everyday-crossbody-bag",
        description: "A compact crossbody bag with useful pockets and an adjustable strap.",
        price: 3490,
        image: image("photo-1548036328-c9fa89d128fa"),
        category: "fashion",
        stockQuantity: 11,
    },
    {
        name: "Lightweight Weekend Jacket",
        slug: "lightweight-weekend-jacket",
        description: "A packable layer for cool mornings, light rain and weekend plans.",
        price: 6290,
        image: image("photo-1543076447-215ad9ba6923"),
        category: "fashion",
        stockQuantity: 5,
    },
    {
        name: "Daily Hydration Serum",
        slug: "daily-hydration-serum",
        description: "A lightweight hydrating serum designed to layer comfortably into a daily routine.",
        price: 2450,
        image: image("photo-1620916566398-39f1143ab7be"),
        category: "beauty-care",
        stockQuantity: 21,
    },
    {
        name: "Botanical Body Lotion",
        slug: "botanical-body-lotion",
        description: "A fast-absorbing body lotion with a gentle botanical scent.",
        price: 1690,
        image: image("photo-1556229010-6c3f2c9ca5f8"),
        category: "beauty-care",
        stockQuantity: 19,
    },
    {
        name: "Daily Mineral Sunscreen",
        slug: "daily-mineral-sunscreen",
        description: "A comfortable everyday sunscreen with a lightweight, non-greasy feel.",
        price: 2150,
        image: image("photo-1556228578-0d85b1a4d571"),
        category: "beauty-care",
        stockQuantity: 0,
    },
    {
        name: "Gentle Facial Cleanser",
        slug: "gentle-facial-cleanser",
        description: "A mild daily cleanser that leaves skin feeling fresh and comfortable.",
        price: 1850,
        image: image("photo-1608248543803-ba4f8c70ae0b"),
        category: "beauty-care",
        stockQuantity: 13,
    },
    {
        name: "Non-slip Yoga Mat",
        slug: "non-slip-yoga-mat",
        description: "A supportive, grippy mat for stretching, yoga and home workouts.",
        price: 3290,
        image: image("photo-1592432678016-e910b452f9a2"),
        category: "sports-outdoors",
        stockQuantity: 8,
    },
    {
        name: "Adjustable Training Dumbbells",
        slug: "adjustable-training-dumbbells",
        description: "A space-saving pair of adjustable dumbbells for strength training at home.",
        price: 7490,
        image: image("photo-1583454110551-21f2fa2afe61"),
        category: "sports-outdoors",
        stockQuantity: 6,
    },
    {
        name: "Trail Daypack",
        slug: "trail-daypack",
        description: "A comfortable 20-litre daypack with room for a water bottle and essentials.",
        price: 5890,
        image: image("photo-1553062407-98eeb64c6a62"),
        category: "sports-outdoors",
        stockQuantity: 10,
    },
    {
        name: "Insulated Water Bottle",
        slug: "insulated-water-bottle",
        description: "A reusable stainless-steel bottle that keeps drinks cold while you are on the move.",
        price: 1990,
        image: image("photo-1602143407151-7111542de6e8"),
        category: "sports-outdoors",
        stockQuantity: 27,
    },
    {
        name: "Kenyan AA Coffee Beans",
        slug: "kenyan-aa-coffee-beans",
        description: "Locally sourced Kenyan AA whole beans with bright citrus and berry notes.",
        price: 1450,
        image: image("photo-1559056199-641a0ac8b55e"),
        category: "food-pantry",
        stockQuantity: 40,
    },
    {
        name: "Loose Leaf Breakfast Tea",
        slug: "loose-leaf-breakfast-tea",
        description: "A robust, full-bodied black tea packed fresh for a comforting daily brew.",
        price: 980,
        image: image("photo-1544787219-7f47ccb76574"),
        category: "food-pantry",
        stockQuantity: 34,
    },
    {
        name: "Raw Forest Honey",
        slug: "raw-forest-honey",
        description: "A rich, naturally sweet raw honey sourced from small-scale local producers.",
        price: 1250,
        image: image("photo-1587049352851-8d4e89133924"),
        category: "food-pantry",
        stockQuantity: 17,
    },
    {
        name: "Dried Tropical Fruit Mix",
        slug: "dried-tropical-fruit-mix",
        description: "A naturally sweet mix of dried mango, pineapple and banana for easy snacking.",
        price: 750,
        image: image("photo-1610832958506-aa56368176cf"),
        category: "food-pantry",
        stockQuantity: 25,
    },
];
async function seedCatalogue() {
    await connectToDatabase();
    await Promise.all([Category.init(), Product.init()]);
    await Category.bulkWrite(categories.map((category) => ({
        updateOne: {
            filter: { slug: category.slug },
            update: { $set: category },
            upsert: true,
        },
    })));
    const savedCategories = await Category.find()
        .select("_id slug")
        .lean();
    const categoryIds = new Map(savedCategories.map((category) => [category.slug, category._id]));
    await Product.bulkWrite(products.map((product) => {
        const categoryId = categoryIds.get(product.category);
        if (!categoryId) {
            throw new Error(`Missing seeded category: ${product.category}`);
        }
        const { category, ...productFields } = product;
        return {
            updateOne: {
                filter: { slug: product.slug },
                update: {
                    $set: { ...productFields, category: categoryId },
                },
                upsert: true,
            },
        };
    }));
    console.log(`Catalogue seed complete: ${products.length} products across ${categories.length} categories.`);
}
try {
    await seedCatalogue();
}
catch (error) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    console.error(`Catalogue seed failed (${errorName}).`);
    process.exitCode = 1;
}
finally {
    await mongoose.disconnect();
}
