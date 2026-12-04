import mongoose from "mongoose";
import "../config/environment.js";
import { connectToDatabase } from "../config/database.js";
import { hashPassword } from "../security/auth.js";
import { User } from "../models/User.js";
async function bootstrapAdmin() {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        throw new Error("Set a valid ADMIN_EMAIL for this command.");
    }
    if (!password || password.length < 12 || password.length > 128) {
        throw new Error("Set an ADMIN_PASSWORD between 12 and 128 characters.");
    }
    await connectToDatabase();
    const existing = await User.findOne({ email });
    if (existing) {
        existing.role = "admin";
        await existing.save();
        console.log("Existing account granted administrator access.");
        return;
    }
    await User.create({
        name: "ShopSmart Administrator",
        email,
        passwordHash: await hashPassword(password),
        role: "admin",
    });
    console.log("Administrator account created.");
}
try {
    await bootstrapAdmin();
}
catch (error) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    const message = error instanceof Error &&
        (error.message.startsWith("Set a valid ") ||
            error.message.startsWith("Set an ADMIN_PASSWORD"))
        ? error.message
        : `Administrator bootstrap failed (${errorName}).`;
    console.error(message);
    process.exitCode = 1;
}
finally {
    await mongoose.disconnect();
}
