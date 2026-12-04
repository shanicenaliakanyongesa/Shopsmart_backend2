import { createHmac, timingSafeEqual } from "node:crypto";
import { HttpError } from "../utils/HttpError.js";
const currency = "KES";
export function assertVerifiedPaystackTransaction(transaction, payment, customerEmail) {
    if (transaction.domain !== "test" ||
        transaction.reference !== payment.reference ||
        transaction.amount !== payment.amountMinor ||
        transaction.currency !== payment.currency ||
        (transaction.customer?.email &&
            transaction.customer.email.toLowerCase() !== customerEmail.toLowerCase())) {
        throw new HttpError(409, "The verified Paystack transaction does not match this order.");
    }
}
function isLocalHost(hostname) {
    return hostname === "localhost" || hostname === "127.0.0.1";
}
export function getPaystackConfig() {
    const secretKey = process.env.PAYSTACK_SECRET_KEY?.trim() ?? "";
    if (!/^sk_test_[A-Za-z0-9]{20,}$/.test(secretKey)) {
        throw new HttpError(503, "Paystack test payments are not configured. Set a Paystack test secret in backend/.env.");
    }
    let baseUrl;
    try {
        baseUrl = new URL(process.env.PAYSTACK_BASE_URL ?? "");
    }
    catch {
        throw new HttpError(503, "PAYSTACK_BASE_URL must be a valid HTTPS URL.");
    }
    if (baseUrl.protocol !== "https:" ||
        baseUrl.username ||
        baseUrl.password ||
        baseUrl.search ||
        baseUrl.hash) {
        throw new HttpError(503, "PAYSTACK_BASE_URL must be a valid HTTPS URL.");
    }
    const callbackValue = process.env.PAYSTACK_CALLBACK_URL?.trim() ?? "";
    let callbackUrl;
    try {
        callbackUrl = new URL(callbackValue);
    }
    catch {
        throw new HttpError(503, "PAYSTACK_CALLBACK_URL must be a valid URL.");
    }
    if (callbackUrl.protocol !== "https:" &&
        !(callbackUrl.protocol === "http:" && isLocalHost(callbackUrl.hostname))) {
        throw new HttpError(503, "PAYSTACK_CALLBACK_URL must use HTTPS, except for localhost development.");
    }
    return { baseUrl, secretKey, callbackUrl: callbackUrl.toString() };
}
export function amountToSubunit(amountKes) {
    if (!Number.isFinite(amountKes) || amountKes <= 0) {
        throw new HttpError(400, "The order total must be a positive KES amount.");
    }
    const amountMinor = Math.round((amountKes + Number.EPSILON) * 100);
    if (!Number.isSafeInteger(amountMinor) ||
        Math.abs(amountKes - amountMinor / 100) > 1e-8) {
        throw new HttpError(400, "The order total must have at most two decimal places.");
    }
    return amountMinor;
}
function paystackUrl(baseUrl, path) {
    const base = new URL(baseUrl.toString());
    if (!base.pathname.endsWith("/")) {
        base.pathname += "/";
    }
    return new URL(path, base);
}
async function paystackRequest(path, init) {
    const config = getPaystackConfig();
    let response;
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
    }
    catch {
        throw new HttpError(502, "Could not connect to Paystack. Please retry.");
    }
    let envelope;
    try {
        envelope = (await response.json());
    }
    catch {
        throw new HttpError(502, "Paystack returned an unreadable response.");
    }
    if (!response.ok || envelope.status !== true || envelope.data === undefined) {
        const providerMessage = typeof envelope.message === "string"
            ? envelope.message.replace(/[\r\n]/g, " ").slice(0, 180)
            : "";
        throw new HttpError(502, providerMessage
            ? `Paystack could not complete the request: ${providerMessage}`
            : `Paystack could not complete the request (HTTP ${response.status}).`);
    }
    return envelope.data;
}
export async function initializePaystackTransaction(input) {
    const config = getPaystackConfig();
    const result = await paystackRequest("transaction/initialize", {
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
    if (typeof result.authorization_url !== "string" ||
        typeof result.access_code !== "string" ||
        result.reference !== input.reference) {
        throw new HttpError(502, "Paystack returned an invalid checkout response.");
    }
    let authorizationUrl;
    try {
        authorizationUrl = new URL(result.authorization_url);
    }
    catch {
        throw new HttpError(502, "Paystack returned an invalid checkout URL.");
    }
    if (authorizationUrl.protocol !== "https:" ||
        authorizationUrl.hostname !== "checkout.paystack.com") {
        throw new HttpError(502, "Paystack returned an untrusted checkout URL.");
    }
    return {
        authorizationUrl: authorizationUrl.toString(),
        accessCode: result.access_code,
        reference: input.reference,
    };
}
export function verifyPaystackWebhookSignature(rawBody, paystackSignature, legacySignature, webhookSecret, secretKey, nowSeconds = Math.floor(Date.now() / 1000)) {
    if (!Buffer.isBuffer(rawBody)) {
        return false;
    }
    if (paystackSignature && webhookSecret) {
        let timestamp;
        const signatures = [];
        for (const part of paystackSignature.split(",")) {
            const separator = part.indexOf("=");
            if (separator < 0)
                continue;
            const key = part.slice(0, separator).trim();
            const value = part.slice(separator + 1).trim();
            if (key === "t") {
                if (timestamp !== undefined || !/^\d+$/.test(value)) {
                    timestamp = undefined;
                    signatures.length = 0;
                    break;
                }
                timestamp = Number(value);
            }
            else if (key === "v1") {
                const keySeparator = value.indexOf(":");
                if (keySeparator > 0) {
                    signatures.push(value.slice(keySeparator + 1));
                }
            }
        }
        if (timestamp !== undefined &&
            Math.abs(nowSeconds - timestamp) <= 300) {
            const expected = createHmac("sha512", webhookSecret)
                .update(`${timestamp}.`)
                .update(rawBody)
                .digest();
            for (const signature of signatures) {
                if (!/^[0-9a-f]{128}$/i.test(signature))
                    continue;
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
export async function verifyPaystackTransaction(reference) {
    return paystackRequest(`transaction/verify/${encodeURIComponent(reference)}`);
}
