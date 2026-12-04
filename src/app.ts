import cors from "cors";
import express, { type ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import adminRouter from "./routes/admin.js";
import authRouter from "./routes/auth.js";
import cartRouter from "./routes/cart.js";
import catalogueRouter from "./routes/catalogue.js";
import ordersRouter from "./routes/orders.js";
import paymentsRouter, {
  paystackWebhookHandler,
} from "./routes/payments.js";
import { HttpError } from "./utils/HttpError.js";

const app = express();
const allowedOrigins = [
  process.env.CLIENT_URL ?? "http://127.0.0.1:5173",
  "http://127.0.0.1:5173",
  "http://localhost:5173",
  "https://shopsmart-pink.vercel.app",
];

app.use(
  cors({
    origin: allowedOrigins,
    credentials: true,
  }),
);
app.post(
  "/api/payments/webhook",
  express.raw({ type: "application/json", limit: "256kb" }),
  paystackWebhookHandler,
);
app.use(express.json({ limit: "10kb" }));
app.use("/api/auth", authRouter);
app.use("/api", catalogueRouter);
app.use("/api/cart", cartRouter);
app.use("/api/orders", ordersRouter);
app.use("/api/payments", paymentsRouter);
app.use("/api/admin", adminRouter);

app.get("/api/health", (_request, response) => {
  const databaseStates: Record<number, string> = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting",
  };
  const databaseStatus =
    databaseStates[mongoose.connection.readyState] ?? "unknown";

  response.json({
    service: "shopsmart-api",
    status: "ok",
    database: {
      status: databaseStatus,
    },
  });
});

const errorHandler: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }

  const statusCode = error instanceof HttpError ? error.statusCode : 500;
  if (statusCode === 500) {
    const errorName = error instanceof Error ? error.name : "UnknownError";
    console.error(`API request failed (${errorName}).`);
  }
  response.status(statusCode).json({
    error:
      error instanceof HttpError
        ? error.message
        : "An unexpected server error occurred.",
  });
};

app.use(errorHandler);

export default app;
