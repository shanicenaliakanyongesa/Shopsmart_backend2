import { Router } from "express";
import { User } from "../models/User.js";
import { clearSessionCookie, createAuthToken, getSessionToken, hashPassword, setSessionCookie, verifyAuthToken, verifyPassword, } from "../security/auth.js";
import { HttpError } from "../utils/HttpError.js";
const authRouter = Router();
function publicUser(user) {
    return {
        id: String(user._id),
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
    };
}
function bodyString(body, key) {
    if (!body || typeof body !== "object") {
        return "";
    }
    const value = body[key];
    return typeof value === "string" ? value.trim() : "";
}
authRouter.post("/register", async (request, response) => {
    const name = bodyString(request.body, "name");
    const email = bodyString(request.body, "email").toLowerCase();
    const phone = bodyString(request.body, "phone");
    const password = request.body && typeof request.body.password === "string"
        ? request.body.password
        : "";
    if (name.length < 2 || name.length > 80) {
        throw new HttpError(400, "Name must be between 2 and 80 characters.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
        throw new HttpError(400, "Enter a valid email address.");
    }
    if (password.length < 8 || password.length > 128) {
        throw new HttpError(400, "Password must be between 8 and 128 characters.");
    }
    if (phone.length > 32) {
        throw new HttpError(400, "Phone number cannot exceed 32 characters.");
    }
    if (await User.exists({ email })) {
        throw new HttpError(409, "An account with that email already exists.");
    }
    let user;
    try {
        user = await User.create({
            name,
            email,
            phone,
            passwordHash: await hashPassword(password),
            role: "customer",
        });
    }
    catch (error) {
        if (error &&
            typeof error === "object" &&
            "code" in error &&
            error.code === 11000) {
            throw new HttpError(409, "An account with that email already exists.");
        }
        throw error;
    }
    setSessionCookie(response, createAuthToken(String(user._id), user.role));
    response.status(201).json({ user: publicUser(user) });
});
authRouter.post("/login", async (request, response) => {
    const email = bodyString(request.body, "email").toLowerCase();
    const password = request.body && typeof request.body.password === "string"
        ? request.body.password
        : "";
    const user = await User.findOne({ email }).select("+passwordHash");
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
        throw new HttpError(401, "Email or password is incorrect.");
    }
    setSessionCookie(response, createAuthToken(String(user._id), user.role));
    response.json({ user: publicUser(user) });
});
authRouter.get("/me", async (request, response) => {
    const token = getSessionToken(request);
    const claims = token ? verifyAuthToken(token) : null;
    if (!claims) {
        response.json({ user: null });
        return;
    }
    const user = await User.findById(claims.sub).select("_id name email phone role");
    if (!user) {
        response.json({ user: null });
        return;
    }
    response.json({ user: publicUser(user) });
});
authRouter.post("/logout", (_request, response) => {
    clearSessionCookie(response);
    response.status(204).end();
});
export default authRouter;
