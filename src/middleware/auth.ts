import type { RequestHandler } from "express";
import { User } from "../models/User.js";
import { getSessionToken, verifyAuthToken } from "../security/auth.js";

export const requireAuth: RequestHandler = async (request, response, next) => {
  const token = getSessionToken(request);
  const claims = token ? verifyAuthToken(token) : null;
  if (!claims) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  const user = await User.findById(claims.sub).select("_id role").lean();
  if (!user) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }

  request.auth = { userId: String(user._id), role: user.role };
  next();
};

export const requireAdmin: RequestHandler = (request, response, next) => {
  if (!request.auth) {
    response.status(401).json({ error: "Authentication required." });
    return;
  }
  if (request.auth.role !== "admin") {
    response.status(403).json({ error: "Administrator access required." });
    return;
  }
  next();
};
