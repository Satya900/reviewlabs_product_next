import "server-only";
import crypto from "node:crypto";
import { env } from "@/lib/env";

// Cashfree Payment Gateway REST API (subscriptions and one-time orders), with
// fetch. Plans for creators in India: Cashfree subscriptions into Reviewlabs'
// own account, authorised by the creator with UPI AutoPay or a card mandate.
// PayPal can't take payments within India.

const API_VERSION = "2026-01-01";
const base = () => (env.cashfreeEnv() === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg");

export class CashfreeError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

async function api<T>(path: string, init: { method?: string; body?: unknown; idempotencyKey?: string } = {}): Promise<T> {
  const res = await fetch(`${base()}${path}`, {
    method: init.method ?? "GET",
    headers: {
      "x-client-id": env.cashfreeAppId(),
      "x-client-secret": env.cashfreeSecretKey(),
      "x-api-version": API_VERSION,
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...(init.idempotencyKey ? { "x-idempotency-key": init.idempotencyKey } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { message?: string; code?: string };
  if (!res.ok) throw new CashfreeError(`${path}: HTTP ${res.status} ${data.code ?? ""} ${data.message ?? ""}`.trim(), res.status, data.code);
  return data;
}

export type CashfreeSubscriptionStatus =
  | "INITIALIZED"
  | "BANK_APPROVAL_PENDING"
  | "ACTIVE"
  | "ON_HOLD"
  | "PAUSED"
  | "CUSTOMER_PAUSED"
  | "CANCELLED"
  | "CUSTOMER_CANCELLED"
  | "COMPLETED"
  | "EXPIRED"
  | "LINK_EXPIRED"
  | "CARD_EXPIRED";

// The subset of Cashfree's subscription entity we use.
export type CashfreeSubscription = {
  subscription_id: string;
  cf_subscription_id?: string | number;
  subscription_session_id?: string;
  subscription_status: CashfreeSubscriptionStatus;
  subscription_first_charge_time?: string | null;
  next_schedule_date?: string | null;
  plan_details?: { plan_id?: string | null; plan_amount?: number | null };
  subscription_tags?: Record<string, string> | null;
};

export type CashfreeSubscriptionPayment = {
  payment_id: string;
  cf_payment_id?: string | number;
  subscription_id?: string;
  payment_type: "AUTH" | "CHARGE" | string;
  payment_status: string;
  payment_amount: number;
  payment_schedule_date?: string | null;
  payment_initiated_date?: string | null;
};

// Cashfree takes a 10-digit Indian mobile number.
const localPhone = (e164: string) => e164.replace(/^\+91/, "").replace(/\D/g, "");

type Customer = { name: string | null; email: string; phone: string };

export function createSubscription(input: {
  subscriptionId: string;
  planId: string;
  customer: Customer;
  firstChargeAt: Date;
  returnUrl: string;
  tags: Record<string, string>;
}): Promise<CashfreeSubscription> {
  return api<CashfreeSubscription>("/subscriptions", {
    method: "POST",
    idempotencyKey: crypto.randomUUID(),
    body: {
      subscription_id: input.subscriptionId,
      customer_details: { customer_name: input.customer.name || undefined, customer_email: input.customer.email, customer_phone: localPhone(input.customer.phone) },
      plan_details: { plan_id: input.planId },
      // ₹1 to set up the mandate, refunded; the first plan charge comes at firstChargeAt.
      authorization_details: { authorization_amount: 1, authorization_amount_refund: true, payment_methods: ["upi", "card"] },
      subscription_meta: { return_url: input.returnUrl, notification_channel: ["EMAIL", "SMS"] },
      subscription_first_charge_time: input.firstChargeAt.toISOString(),
      // Up to 10 years of renewals; the creator can cancel any time.
      subscription_expiry_time: new Date(Date.now() + 10 * 365 * 86_400_000).toISOString(),
      subscription_tags: input.tags,
    },
  });
}

export const getSubscription = (id: string) => api<CashfreeSubscription>(`/subscriptions/${encodeURIComponent(id)}`);

export const subscriptionPayments = (id: string) => api<CashfreeSubscriptionPayment[]>(`/subscriptions/${encodeURIComponent(id)}/payments`);

// CANCEL stops all future charges straight away. CHANGE_PLAN moves future
// charges to another plan (up to the original plan's maximum amount).
export function manageSubscription(id: string, action: "CANCEL" | "CHANGE_PLAN", planId?: string): Promise<CashfreeSubscription> {
  return api<CashfreeSubscription>(`/subscriptions/${encodeURIComponent(id)}/manage`, {
    method: "POST",
    body: { subscription_id: id, action, ...(planId ? { action_details: { plan_id: planId } } : {}) },
  });
}

// One-time orders: the prorated part of an upgrade.
export type CashfreeOrder = { order_id: string; order_status: "ACTIVE" | "PAID" | "EXPIRED" | "TERMINATED" | string; order_amount: number; payment_session_id?: string; order_tags?: Record<string, string> | null };
export type CashfreeOrderPayment = { cf_payment_id: string | number; payment_status: string; payment_amount: number; payment_time?: string | null };

export function createOrder(input: { orderId: string; paise: number; customer: Customer & { id: string }; returnUrl: string; note: string; tags: Record<string, string> }): Promise<CashfreeOrder> {
  return api<CashfreeOrder>("/orders", {
    method: "POST",
    idempotencyKey: crypto.randomUUID(),
    body: {
      order_id: input.orderId,
      order_amount: input.paise / 100,
      order_currency: "INR",
      customer_details: {
        customer_id: input.customer.id,
        customer_name: input.customer.name || undefined,
        customer_email: input.customer.email,
        customer_phone: localPhone(input.customer.phone),
      },
      order_meta: { return_url: input.returnUrl },
      order_note: input.note,
      order_tags: input.tags,
    },
  });
}

export const getOrder = (id: string) => api<CashfreeOrder>(`/orders/${encodeURIComponent(id)}`);
export const orderPayments = (id: string) => api<CashfreeOrderPayment[]>(`/orders/${encodeURIComponent(id)}/payments`);

// Webhook signature: Base64(HMAC_SHA256(timestamp + raw body, secret)).
export function verifyWebhookSignature(rawBody: string, timestamp: string, signature: string): boolean {
  const expected = crypto.createHmac("sha256", env.cashfreeWebhookSecret()).update(timestamp + rawBody).digest("base64");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
