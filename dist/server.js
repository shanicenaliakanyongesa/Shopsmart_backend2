import mongoose from "mongoose";
import "./config/environment.js";
const port = Number(process.env.PORT ?? 5000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
}
async function start() {
    const [{ default: app }, { connectToDatabase }] = await Promise.all([
        import("./app.js"),
        import("./config/database.js"),
    ]);
    await connectToDatabase();
    console.log("Connected to MongoDB.");
    const server = app.listen(port, "127.0.0.1", () => {
        console.log(`ShopSmart API listening at http://127.0.0.1:${port}`);
    });
    function shutdown() {
        server.close(() => {
            void mongoose.disconnect().then(() => {
                process.exitCode = 0;
            }, (error) => {
                const errorName = error instanceof Error ? error.name : "Unknown";
                console.error(`MongoDB disconnect failed (${errorName}).`);
                process.exitCode = 1;
            });
        });
    }
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
}
void start().catch(async (error) => {
    if (error instanceof Error &&
        error.message === "Missing required environment variable MONGODB_URI.") {
        console.error(error.message);
    }
    else {
        const errorName = error instanceof Error ? error.name : "Unknown";
        console.error(`ShopSmart backend startup failed (${errorName}). Check the Atlas URI, Atlas network access, and database-user credentials.`);
    }
    try {
        await mongoose.disconnect();
    }
    catch (disconnectError) {
        const errorName = disconnectError instanceof Error ? disconnectError.name : "Unknown";
        console.error(`MongoDB cleanup failed (${errorName}).`);
    }
    process.exitCode = 1;
});
