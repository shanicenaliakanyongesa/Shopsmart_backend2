import {
  createHmac,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import type { Request, Response } from "express";
import type { UserRole } from "../models/User.js";

const sessionCookie = "shopsmart_session";
const tokenLifetimeSeconds = 12 * 60 * 60;
const passwordKeyLength = 64;

type AuthClaims = {
  sub: string;
  role: UserRole;
  iat: number;
  exp: number;
  iss: "shopsmart-api";
  aud: "shopsmart-web";
};

function getJwtSecret() {
  const secret = process.env.JWT_SECRET?.trim();
  if (!secret || Buffer.byteLength(secret) < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 bytes.");
  }
  return secret;
}

export function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, passwordKeyLength, (error, derivedKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(`scrypt$${salt.toString("base64url")}$${derivedKey.toString("base64url")}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, saltValue, keyValue] = storedHash.split("$");
  if (algorithm !== "scrypt" || !saltValue || !keyValue) {
    return Promise.resolve(false);
  }

  const salt = Buffer.from(saltValue, "base64url");
  const expectedKey = Buffer.from(keyValue, "base64url");
  if (expectedKey.length !== passwordKeyLength) {
    return Promise.resolve(false);
  }

  return new Promise((resolve, reject) => {
    scryptCallback(password, salt, expectedKey.length, (error, actualKey) => {
      if (error) {
        reject(error);
        return;
      }
      resolve(timingSafeEqual(expectedKey, actualKey));
    });
  });
}

function encodeJson(value: object) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

export function createAuthToken(userId: string, role: UserRole) {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: "HS256", typ: "JWT" });
  const payload = encodeJson({
    sub: userId,
    role,
    iat: issuedAt,
    exp: issuedAt + tokenLifetimeSeconds,
    iss: "shopsmart-api",
    aud: "shopsmart-web",
  } satisfies AuthClaims);
  const unsignedToken = `${header}.${payload}`;
  const signature = createHmac("sha256", getJwtSecret())
    .update(unsignedToken)
    .digest("base64url");
  return `${unsignedToken}.${signature}`;
}

export function verifyAuthToken(token: string): AuthClaims | null {
  const parts = token.split(".");
  if (parts.length !== 3) {
    return null;
  }

  try {
    const header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== "HS256" || header.typ !== "JWT") {
      return null;
    }

    const expected = createHmac("sha256", getJwtSecret())
      .update(`${parts[0]}.${parts[1]}`)
      .digest();
    const actual = Buffer.from(parts[2], "base64url");
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return null;
    }

    const claims = JSON.parse(
      Buffer.from(parts[1], "base64url").toString("utf8"),
    ) as Partial<AuthClaims>;
    const now = Math.floor(Date.now() / 1000);
    if (
      typeof claims.sub !== "string" ||
      !["customer", "admin"].includes(claims.role ?? "") ||
      typeof claims.exp !== "number" ||
      claims.exp <= now ||
      claims.iss !== "shopsmart-api" ||
      claims.aud !== "shopsmart-web"
    ) {
      return null;
    }
    return claims as AuthClaims;
  } catch {
    return null;
  }
}

function getCookieToken(request: Request) {
  const cookie = request.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${sessionCookie}=`));
  return cookie?.slice(sessionCookie.length + 1);
}

export function setSessionCookie(response: Response, token: string) {
  const isProduction = process.env.NODE_ENV === "production";
  const sameSite = isProduction ? "None" : "Lax";
  const secure = isProduction ? "; Secure" : "";
  response.append(
    "Set-Cookie",
    `${sessionCookie}=${token}; HttpOnly; SameSite=${sameSite}; Path=/api; Max-Age=${tokenLifetimeSeconds}${secure}`,
  );
}

export function clearSessionCookie(response: Response) {
  const isProduction = process.env.NODE_ENV === "production";
  const sameSite = isProduction ? "None" : "Lax";
  const secure = isProduction ? "; Secure" : "";
  response.append(
    "Set-Cookie",
    `${sessionCookie}=; HttpOnly; SameSite=${sameSite}; Path=/api; Max-Age=0${secure}`,
  );
}

export function getSessionToken(request: Request) {
  const authorization = request.header("authorization");
  if (authorization?.startsWith("Bearer ")) {
    return authorization.slice(7).trim();
  }
  return getCookieToken(request);
}
