import mongoose from "mongoose";
export async function connectToDatabase() {
    const uri = process.env.MONGODB_URI?.trim();
    if (!uri) {
        throw new Error("Missing required environment variable MONGODB_URI.");
    }
    await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 5000,
    });
}
