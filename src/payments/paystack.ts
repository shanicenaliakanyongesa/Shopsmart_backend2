import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "../utils/HttpError.js";

const currency = "KES" as const;

export interface PaystackTransaction {
  id: number;
  domain: string;
  status: string;
  reference: string;
  amount: number;
  currency: string;
  channel?: string;
  paid_at?: string | null;
  customer?: { email?: string };
}

export function assertVerifiedPaystackTransaction(
  transaction: PaystackTransaction,
  payment: {
    reference: string;
    amountMinor: number;
    currency: string;
  },
  customerEmail: string,
): void {
  if (
    transaction.domain !== "test" ||
    transaction.reference !== payment.reference ||
    transaction.amount !== payment.amountMinor ||
    transaction.currency !== payment.currency ||
    (transaction.customer?.email &&
      transaction.customer.email.toLowerCase() !== customerEmail.toLowerCase())
  ) {
    throw new HttpError(
      409,
      "The verified Paystack transaction does not match this order.",
    );
  }
}

interface PaystackConfig {
  baseUrl: URL;
  secretKey: string;
  callbackUrl: string;
}

interface PaystackEnvelope<T> {
  status?: unknown;
  message?: unknown;
  data?: T;
}

function isLocalHost(hostname: string) {
  return hostname === "localhost" || hostname === "127.0.0.1";
}

export function getPaystackConfig(): PaystackConfig {
  const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim() ?? "";
  if (!/^sk_test_[A-Za-z0-9]{20,}$/.test(secretKey)) {
    throw new HttpError(
      503,
      "Paystack test payments are not configured. Set a Paystack test secret in backend/.env.",
    );
  }

  let baseUrl: URL;
  try {
    baseUrl = new URL(process.env.PAYSTACK_BASE_URL ?? "");
  } catch {
    throw new HttpError(503, "PAYSTACK_BASE_URL must be a valid HTTPS URL.");
  }
  if (
    baseUrl.protocol !== "https:" ||
    baseUrl.username ||
    baseUrl.password ||
    baseUrl.search ||
    baseUrl.hash
  ) {
    throw new HttpError(503, "PAYSTACK_BASE_URL must be a valid HTTPS URL.");
  }

  const callbackValue = process.env.PAYSTACK_CALLBACK_URL?.trim() ?? "";
  let callbackUrl: URL;
  try {
    callbackUrl = new URL(callbackValue);
  } catch {
    throw new HttpError(503, "PAYSTACK_CALLBACK_URL must be a valid URL.");
  }
  if (
    callbackUrl.protocol !== "https:" &&
    !(callbackUrl.protocol === "http:" && isLocalHost(callbackUrl.hostname))
  ) {
    throw new HttpError(
      503,
      "PAYSTACK_CALLBACK_URL must use HTTPS, except for localhost development.",
    );
  }

  return { baseUrl, secretKey, callbackUrl: callbackUrl.toString() };
}

export function amountToSubunit(amountKes: number): number {
  if (!Number.isFinite(amountKes) || amountKes <= 0) {
    throw new HttpError(400, "The order total must be a positive KES amount.");
  }

  const amountMinor = Math.round((amountKes + Number.EPSILON) * 100);
  if (
    !Number.isSafeInteger(amountMinor) ||
    Math.abs(amountKes - amountMinor / 100) > 1e-8
  ) {
    throw new HttpError(400, "The order total must have at most two decimal places.");
  }
  return amountMinor;
}

function paystackUrl(baseUrl: URL, path: string): URL {
  const base = new URL(baseUrl.toString());
  if (!base.pathname.endsWith("/")) {
    base.pathname += "/";
  }
  return new URL(path, base);
}

async function paystackRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const config = getPaystackConfig();
  let response: Response;
  try {
    response = await fetch(paystackUrl(config.baseUrl, path), {
      ...init,
      headers: {
        Authorization: `Bearer ${config.secretKey}`,
        "Content-Type": "application/json",
        ...init?.headers,
      },
      signal: AbortSignal.timeout(20000),
    });
  } catch {
    throw new HttpError(502, "Could not connect to Paystack. Please retry.");
  }

  let envelope: PaystackEnvelope<T>;
  try {
    envelope = (await response.json()) as PaystackEnvelope<T>;
  } catch {
    throw new HttpError(502, "Paystack returned an unreadable response.");
  }
  if (!response.ok || envelope.status !== true || envelope.data === undefined) {
    const providerMessage =
      typeof envelope.message === "string"
        ? envelope.message.replace(/[\r\n]/g, " ").slice(0, 180)
        : "";
    throw new HttpError(
      502,
      providerMessage
        ? `Paystack could not complete the request: ${providerMessage}`
        : `Paystack could not complete the request (HTTP ${response.status}).`,
    );
  }
  return envelope.data;
}

export async function initializePaystackTransaction(input: {
  email: string;
  amountMinor: number;
  reference: string;
  orderId: string;
  orderNumber: string;
}): Promise<{ authorizationUrl: string; accessCode: string; reference: string }> {
  const config = getPaystackConfig();
  const result = await paystackRequest<{
    authorization_url?: unknown;
    access_code?: unknown;
    reference?: unknown;
  }>("transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: String(input.amountMinor),
      currency,
      callback_url: config.callbackUrl,
      reference: input.reference,
      metadata: {
        order_id: input.orderId,
        order_number: input.orderNumber,
      },
    }),
  });

  if (
    typeof result.authorization_url !== "string" ||
    typeof result.access_code !== "string" ||
    result.reference !== input.reference
  ) {
    throw new HttpError(502, "Paystack returned an invalid checkout response.");
  }

  let authorizationUrl: URL;
  try {
    authorizationUrl = new URL(result.authorization_url);
  } catch {
    throw new HttpError(502, "Paystack returned an invalid checkout URL.");
  }
  if (
    authorizationUrl.protocol !== "https:" ||
    authorizationUrl.hostname !== "checkout.paystack.com"
  ) {
    throw new HttpError(502, "Paystack returned an untrusted checkout URL.");
  }

  return {
    authorizationUrl: authorizationUrl.toString(),
    accessCode: result.access_code,
    reference: input.reference,
  };
}

export function verifyPaystackWebhookSignature(
  rawBody: Buffer,
  paystackSignature: string | undefined,
  legacySignature: string | undefined,
  webhookSecret: string | undefined,
  secretKey: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!Buffer.isBuffer(rawBody)) {
    return false;
  }

  if (paystackSignature && webhookSecret) {
    let timestamp: number | undefined;
    const signatures: string[] = [];
    for (const part of paystackSignature.split(",")) {
      const separator = part.indexOf("=");
      if (separator < 0) continue;
      const key = part.slice(0, separator).trim();
      const value = part.slice(separator + 1).trim();
      if (key === "t") {
        if (timestamp !== undefined || !/^\d+$/.test(value)) {
          timestamp = undefined;
          signatures.length = 0;
          break;
        }
        timestamp = Number(value);
      } else if (key === "v1") {
        const keySeparator = value.indexOf(":");
        if (keySeparator > 0) {
          signatures.push(value.slice(keySeparator + 1));
        }
      }
    }

    if (
      timestamp !== undefined &&
      Math.abs(nowSeconds - timestamp) <= 300
    ) {
      const expected = createHmac("sha512", webhookSecret)
        .update(`${timestamp}.`)
        .update(rawBody)
        .digest();
      for (const signature of signatures) {
        if (!/^[0-9a-f]{128}$/i.test(signature)) continue;
        const supplied = Buffer.from(signature, "hex");
        if (supplied.length === expected.length && timingSafeEqual(expected, supplied)) {
          return true;
        }
      }
    }
  }

  if (legacySignature && /^[0-9a-f]{128}$/i.test(legacySignature)) {
    const expected = createHmac("sha512", secretKey).update(rawBody).digest();
    const supplied = Buffer.from(legacySignature, "hex");
    if (supplied.length === expected.length && timingSafeEqual(expected, supplied)) {
      return true;
    }
  }
  return false;
}

export async function verifyPaystackTransaction(
  reference: string,
): Promise<PaystackTransaction> {
  return paystackRequest<PaystackTransaction>(
    `transaction/verify/${encodeURIComponent(reference)}`,
  );
}
