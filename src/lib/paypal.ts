import "server-only";
import { env } from "@/lib/env";
import { minorToDecimalString } from "@/lib/money";

// PayPal REST API, with fetch (the Worker runtime has no PayPal SDK).
//
// Only plan billing uses it: Creator and Pro plans can be PayPal
// subscriptions into Reviewlabs' own account. Buyers pay through Razorpay.

const apiBase = () => (env.paypalEnv() === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com");

let token: { value: string; expiresAt: number } | null = null;

async function accessToken(): Promise<string> {
  if (token && token.expiresAt > Date.now() + 60_000) return token.value;
  const res = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: { authorization: basicAuth(), "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  if (!res.ok) throw new PayPalError(`token: HTTP ${res.status}`, res.status);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  token = { value: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 };
  return token.value;
}

const basicAuth = () => `Basic ${btoa(`${env.paypalClientId()}:${env.paypalClientSecret()}`)}`;

export class PayPalError extends Error {
  constructor(message: string, readonly status: number, readonly issue?: string) {
    super(message);
  }
}

async function api<T>(path: string, init: { method?: string; body?: unknown; requestId?: string } = {}): Promise<T> {
  const res = await fetch(`${apiBase()}${path}`, {
    method: init.method ?? "GET",
    headers: {
      authorization: `Bearer ${await accessToken()}`,
      "content-type": "application/json",
      prefer: "return=representation",
      // Makes retries of the same request safe.
      ...(init.requestId ? { "paypal-request-id": init.requestId } : {}),
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const data = (await res.json().catch(() => ({}))) as T & { name?: string; message?: string; details?: { issue?: string; description?: string }[] };
  if (!res.ok) {
    const issue = data.details?.[0]?.issue;
    throw new PayPalError(`${path}: HTTP ${res.status} ${issue ?? data.name ?? ""} ${data.details?.[0]?.description ?? data.message ?? ""}`.trim(), res.status, issue);
  }
  return data;
}

// ---------------------------------------------------------------- plan subscriptions
// Creator and Pro plans are PayPal subscriptions into Reviewlabs' own account.
// The creator approves on PayPal's site and comes back to /api/billing/return.

type Amount = { currency_code: string; value: string };

export type PayPalSubscription = {
  id: string;
  status: "APPROVAL_PENDING" | "APPROVED" | "ACTIVE" | "SUSPENDED" | "CANCELLED" | "EXPIRED";
  plan_id: string;
  start_time?: string;
  custom_id?: string;
  billing_info?: { next_billing_time?: string; failed_payments_count?: number; last_payment?: { amount: Amount; time: string } };
  links?: { rel: string; href: string }[];
};

export async function createSubscription(input: {
  planId: string;
  creatorId: string;
  // Billing starts here (the end of the trial, or of the Creator period on an upgrade).
  startTime?: Date;
  // Charged straight away: the prorated part of an upgrade.
  setupFee?: { minor: number; currency: string };
  returnUrl: string;
  cancelUrl: string;
  email: string;
  name: string | null;
}): Promise<{ subscription: PayPalSubscription; approveUrl: string }> {
  const subscription = await api<PayPalSubscription>("/v1/billing/subscriptions", {
    method: "POST",
    body: {
      plan_id: input.planId,
      custom_id: input.creatorId,
      ...(input.startTime ? { start_time: input.startTime.toISOString() } : {}),
      ...(input.setupFee
        ? { plan: { payment_preferences: { setup_fee: { currency_code: input.setupFee.currency, value: minorToDecimalString(input.setupFee.minor) }, setup_fee_failure_action: "CANCEL" } } }
        : {}),
      subscriber: { email_address: input.email, ...(input.name ? { name: { given_name: input.name.slice(0, 140) } } : {}) },
      application_context: {
        brand_name: "Reviewlabs",
        shipping_preference: "NO_SHIPPING",
        user_action: "SUBSCRIBE_NOW",
        return_url: input.returnUrl,
        cancel_url: input.cancelUrl,
      },
    },
  });
  const approveUrl = subscription.links?.find((l) => l.rel === "approve")?.href;
  if (!approveUrl) throw new PayPalError(`subscription ${subscription.id}: no approve link`, 502);
  return { subscription, approveUrl };
}

export const getSubscription = (id: string) => api<PayPalSubscription>(`/v1/billing/subscriptions/${encodeURIComponent(id)}`);

export async function cancelSubscription(id: string, reason: string): Promise<void> {
  try {
    await api(`/v1/billing/subscriptions/${encodeURIComponent(id)}/cancel`, { method: "POST", body: { reason: reason.slice(0, 128) } });
  } catch (e) {
    // Cancelled or expired already is fine.
    if (e instanceof PayPalError && (e.status === 422 || e.issue === "SUBSCRIPTION_STATUS_INVALID")) return;
    throw e;
  }
}

export type SubscriptionTransaction = {
  id: string;
  status: string;
  time: string;
  amount_with_breakdown: { gross_amount: Amount };
};

// Payments on a subscription in a time window (catches renewals whose webhook was missed).
export async function subscriptionTransactions(id: string, from: Date, to = new Date()): Promise<SubscriptionTransaction[]> {
  const params = new URLSearchParams({ start_time: from.toISOString(), end_time: to.toISOString() });
  const data = await api<{ transactions?: SubscriptionTransaction[] }>(`/v1/billing/subscriptions/${encodeURIComponent(id)}/transactions?${params}`);
  return data.transactions ?? [];
}

// ---------------------------------------------------------------- webhooks

export type PayPalWebhookEvent = {
  id: string;
  event_type: string;
  resource: Record<string, unknown>;
};

// Asks PayPal whether a webhook delivery is genuine (the documented check;
// it needs the exact headers PayPal sent and our webhook's ID).
export async function verifyWebhook(headers: Headers, event: unknown): Promise<boolean> {
  const h = (name: string) => headers.get(name) ?? "";
  if (!h("paypal-transmission-id") || !h("paypal-transmission-sig")) return false;
  const result = await api<{ verification_status: string }>("/v1/notifications/verify-webhook-signature", {
    method: "POST",
    body: {
      auth_algo: h("paypal-auth-algo"),
      cert_url: h("paypal-cert-url"),
      transmission_id: h("paypal-transmission-id"),
      transmission_sig: h("paypal-transmission-sig"),
      transmission_time: h("paypal-transmission-time"),
      webhook_id: env.paypalWebhookId(),
      webhook_event: event,
    },
  });
  return result.verification_status === "SUCCESS";
}
