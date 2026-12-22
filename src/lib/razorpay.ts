import "server-only";
import crypto from "node:crypto";
import { env } from "@/lib/env";

// Razorpay REST API, with fetch (the Razorpay SDK needs Node's http module,
// which the Worker runtime doesn't have).
//
// Everything is paid into Reviewlabs' own account: buyers' orders (each sale
// is owed to its creator on the ledger and paid out later) and creators' plan
// subscriptions, authorised in Razorpay Checkout (UPI AutoPay or a card mandate).

const API = "https://api.razorpay.com/v1";

export class RazorpayError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(`${API}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Basic ${btoa(`${env.razorpayKeyId()}:${env.razorpayKeySecret()}`)}`,
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: { code?: string; description?: string } };
  if (!res.ok) throw new RazorpayError(`${path}: HTTP ${res.status} ${data.error?.description ?? ""}`.trim(), res.status);
  return data;
}

// The subset of Razorpay's subscription entity we use.
export type RazorpaySubscription = {
  id: string;
  plan_id: string;
  status: "created" | "authenticated" | "active" | "pending" | "halted" | "cancelled" | "completed" | "expired" | "paused";
  current_end?: number | null;
  start_at?: number | null;
  ended_at?: number | null;
  notes?: Record<string, string> | unknown[];
};

export type RazorpayPaymentEntity = {
  id: string;
  order_id?: string | null;
  amount: number;
  currency: string;
  status: "created" | "authorized" | "captured" | "refunded" | "failed" | string;
  method?: string;
  // For a payment not in INR: the rupees it was converted to, which Razorpay
  // settles and charges its fee on.
  base_amount?: number | null;
  base_currency?: string | null;
  international?: boolean;
  // Razorpay's charge, including its GST, once the payment is captured.
  fee?: number | null;
  tax?: number | null;
  created_at: number;
};

export type RazorpayRefundEntity = { id: string; payment_id: string; amount: number; status: string; notes?: Record<string, string> | unknown[] };

// A buyer's order, paid in Razorpay Checkout.
export function createOrder(input: { amountPaise: number; currency: string; receipt: string; notes: Record<string, string> }) {
  return api<{ id: string; amount: number; currency: string; status: string }>("/orders", {
    method: "POST",
    body: { amount: input.amountPaise, currency: input.currency, receipt: input.receipt, notes: input.notes },
  });
}

// The payments made against an order (failed attempts included).
export async function orderPayments(orderId: string): Promise<RazorpayPaymentEntity[]> {
  const { items } = await api<{ items: RazorpayPaymentEntity[] }>(`/orders/${encodeURIComponent(orderId)}/payments`);
  return items;
}

// Refunds the payment, in full or in part (amount in paise). Razorpay sends
// refund.* webhooks as it goes through.
export function refundPayment(paymentId: string, amountPaise: number, notes: Record<string, string>) {
  return api<RazorpayRefundEntity>(`/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST",
    body: { amount: amountPaise, speed: "normal", notes },
  });
}

// Refunds created since `from` (unix seconds), a page at a time.
export async function listRefunds(from: number, skip: number): Promise<RazorpayRefundEntity[]> {
  const { items } = await api<{ items: RazorpayRefundEntity[] }>(`/refunds?from=${from}&count=100&skip=${skip}`);
  return items;
}

export async function paymentRefunds(paymentId: string): Promise<RazorpayRefundEntity[]> {
  const { items } = await api<{ items: RazorpayRefundEntity[] }>(`/payments/${encodeURIComponent(paymentId)}/refunds`);
  return items;
}

export function createSubscription(input: {
  planId: string;
  interval: "month" | "year";
  startAt?: Date;
  upfront?: { name: string; paise: number };
  notes: Record<string, string>;
}): Promise<RazorpaySubscription> {
  return api<RazorpaySubscription>("/subscriptions", {
    method: "POST",
    body: {
      plan_id: input.planId,
      total_count: input.interval === "year" ? 10 : 120, // up to 10 years of renewals
      customer_notify: 1,
      ...(input.startAt ? { start_at: Math.floor(input.startAt.getTime() / 1000) } : {}),
      ...(input.upfront ? { addons: [{ item: { name: input.upfront.name, amount: input.upfront.paise, currency: "INR" } }] } : {}),
      notes: input.notes,
    },
  });
}

export const getSubscription = (id: string) => api<RazorpaySubscription>(`/subscriptions/${encodeURIComponent(id)}`);

// At the end of the paid cycle, or straight away.
export function cancelSubscription(id: string, atCycleEnd: boolean): Promise<RazorpaySubscription> {
  return api<RazorpaySubscription>(`/subscriptions/${encodeURIComponent(id)}/cancel`, {
    method: "POST",
    body: { cancel_at_cycle_end: atCycleEnd ? 1 : 0 },
  });
}

export const getPayment = (id: string) => api<RazorpayPaymentEntity>(`/payments/${encodeURIComponent(id)}`);

// Paid invoices of a subscription: its charges, including an upgrade's upfront part.
export async function subscriptionPayments(subscriptionId: string): Promise<RazorpayPaymentEntity[]> {
  const { items } = await api<{ items: { status: string; payment_id: string | null }[] }>(
    `/invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=100`,
  );
  const paid = items.filter((i) => i.status === "paid" && i.payment_id);
  return Promise.all(paid.map((i) => getPayment(i.payment_id!)));
}

export function noteValue(sub: RazorpaySubscription, key: string): string | undefined {
  return sub.notes && !Array.isArray(sub.notes) ? sub.notes[key] : undefined;
}

function safeEqualHex(expected: string, received: string): boolean {
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(received, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Checkout's signature for an order: HMAC_SHA256(order_id + "|" + payment_id, key_secret).
export function verifyOrderSignature(orderId: string, paymentId: string, signature: string): boolean {
  const expected = crypto.createHmac("sha256", env.razorpayKeySecret()).update(`${orderId}|${paymentId}`).digest("hex");
  return safeEqualHex(expected, signature);
}

// Checkout's signature for a subscription: HMAC_SHA256(payment_id + "|" + subscription_id, key_secret).
export function verifySubscriptionSignature(paymentId: string, subscriptionId: string, signature: string): boolean {
  const expected = crypto.createHmac("sha256", env.razorpayKeySecret()).update(`${paymentId}|${subscriptionId}`).digest("hex");
  return safeEqualHex(expected, signature);
}

// RazorpayX webhooks are signed the same way, with the secret set in RazorpayX.
export function verifyPayoutWebhookSignature(rawBody: string, signature: string): boolean {
  const expected = crypto.createHmac("sha256", env.razorpayxWebhookSecret()).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature);
}

// Webhook signature: HMAC_SHA256(raw body, webhook secret).
export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const expected = crypto.createHmac("sha256", env.razorpayWebhookSecret()).update(rawBody).digest("hex");
  return safeEqualHex(expected, signature);
}
