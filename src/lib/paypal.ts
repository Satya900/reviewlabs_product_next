import "server-only";
import { env } from "@/lib/env";
import { decimalStringToMinor, minorToDecimalString } from "@/lib/money";

// PayPal REST API, with fetch (the Worker runtime has no PayPal SDK).
//
// Buyer payments: we create the order with our own credentials and name the
// creator's PayPal account as payee, so the money settles in their account
// ("pay another account"). We capture it, but refunds happen in the
// creator's PayPal. No platform fee is taken, which would need PayPal's
// partner programme.
//
// Plans: PayPal subscriptions into Reviewlabs' own account (below).

const apiBase = () => (env.paypalEnv() === "live" ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com");
const webBase = () => (env.paypalEnv() === "live" ? "https://www.paypal.com" : "https://www.sandbox.paypal.com");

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
      // Makes retries of the same create or capture safe.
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

// ---------------------------------------------------------------- orders

type Amount = { currency_code: string; value: string };

export type PayPalCapture = {
  id: string;
  status: "COMPLETED" | "DECLINED" | "PARTIALLY_REFUNDED" | "PENDING" | "REFUNDED" | "FAILED";
  amount: Amount;
  custom_id?: string;
  invoice_id?: string;
  seller_receivable_breakdown?: { gross_amount: Amount; paypal_fee?: Amount; net_amount?: Amount };
  status_details?: { reason?: string };
};

export type PayPalOrder = {
  id: string;
  status: "CREATED" | "SAVED" | "APPROVED" | "VOIDED" | "COMPLETED" | "PAYER_ACTION_REQUIRED";
  purchase_units?: { custom_id?: string; payments?: { captures?: PayPalCapture[] } }[];
};

export async function createOrder(input: {
  orderId: string;
  amountMinor: number;
  currency: string;
  payeeMerchantId: string;
  description: string;
  brandName: string;
}): Promise<PayPalOrder> {
  return api<PayPalOrder>("/v2/checkout/orders", {
    method: "POST",
    requestId: `create-${input.orderId}`,
    body: {
      intent: "CAPTURE",
      purchase_units: [
        {
          reference_id: input.orderId,
          custom_id: input.orderId,
          invoice_id: input.orderId,
          description: input.description.slice(0, 127),
          amount: { currency_code: input.currency, value: minorToDecimalString(input.amountMinor) },
          payee: { merchant_id: input.payeeMerchantId },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: { brand_name: input.brandName.slice(0, 127), shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" },
        },
      },
    },
  });
}

export const getOrder = (id: string) => api<PayPalOrder>(`/v2/checkout/orders/${encodeURIComponent(id)}`);

export async function captureOrder(id: string): Promise<PayPalOrder> {
  try {
    return await api<PayPalOrder>(`/v2/checkout/orders/${encodeURIComponent(id)}/capture`, { method: "POST", body: {}, requestId: `capture-${id}` });
  } catch (e) {
    // Captured already (a second tab, the webhook or reconcile got there first).
    if (e instanceof PayPalError && e.issue === "ORDER_ALREADY_CAPTURED") return getOrder(id);
    throw e;
  }
}

export function completedCapture(order: PayPalOrder): PayPalCapture | null {
  return order.purchase_units?.[0]?.payments?.captures?.find((c) => c.status === "COMPLETED") ?? null;
}

// The amount and fee of a capture in minor units.
export function captureAmounts(capture: PayPalCapture): { amountMinor: number; currency: string; feeMinor: number } | null {
  const amountMinor = decimalStringToMinor(capture.amount.value);
  if (amountMinor === null) return null;
  const fee = capture.seller_receivable_breakdown?.paypal_fee?.value;
  return { amountMinor, currency: capture.amount.currency_code, feeMinor: (fee && decimalStringToMinor(fee)) || 0 };
}

// ---------------------------------------------------------------- plan subscriptions
// Creator and Pro plans are PayPal subscriptions into Reviewlabs' own account.
// The creator approves on PayPal's site and comes back to /api/billing/return.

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

// ---------------------------------------------------------------- Log in with PayPal
// How a creator connects their PayPal: they sign in to PayPal, and we read
// their account's PayPal ID (also its merchant ID) and verified email. Nothing
// is typed in by hand, so a typo can't send a buyer's money to a stranger.

export function connectUrl(state: string, redirectUri: string): string {
  const params = new URLSearchParams({
    flowEntry: "static",
    client_id: env.paypalClientId(),
    response_type: "code",
    scope: "openid email https://uri.paypal.com/services/paypalattributes",
    redirect_uri: redirectUri,
    state,
  });
  return `${webBase()}/connect?${params}`;
}

export type PayPalAccount = { merchantId: string; email: string | null; verified: boolean };

export async function accountFromCode(code: string): Promise<PayPalAccount> {
  const res = await fetch(`${apiBase()}/v1/oauth2/token`, {
    method: "POST",
    headers: { authorization: basicAuth(), "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "authorization_code", code }),
  });
  if (!res.ok) throw new PayPalError(`connect token: HTTP ${res.status} ${await errorText(res)}`.trim(), res.status);
  const { access_token } = (await res.json()) as { access_token: string };

  // The OpenID Connect userinfo is the documented one (sandbox and live); the
  // older paypalv1.1 schema is a fallback.
  let failure = "";
  for (const path of ["/v1/identity/openidconnect/userinfo?schema=openid", "/v1/identity/oauth2/userinfo?schema=paypalv1.1"]) {
    const info = await fetch(`${apiBase()}${path}`, { headers: { authorization: `Bearer ${access_token}` } });
    if (!info.ok) {
      failure += ` ${path.split("?")[0]}: HTTP ${info.status} ${await errorText(info)};`;
      continue;
    }
    const data = (await info.json()) as {
      payer_id?: string;
      verified_account?: boolean | string;
      email?: string;
      emails?: { value: string; primary?: boolean }[];
    };
    if (!data.payer_id) {
      failure += ` ${path.split("?")[0]}: no payer_id;`;
      continue;
    }
    const email = data.email ?? data.emails?.find((e) => e.primary)?.value ?? data.emails?.[0]?.value ?? null;
    return { merchantId: data.payer_id, email, verified: data.verified_account === true || data.verified_account === "true" };
  }
  throw new PayPalError(`userinfo:${failure}`, 502);
}

// PayPal's error code and description from a failed response, for the logs
// (never the body itself, which can hold account details).
async function errorText(res: Response): Promise<string> {
  const body = (await res.json().catch(() => ({}))) as { error?: string; error_description?: string; name?: string; message?: string; debug_id?: string };
  return [body.error ?? body.name, body.error_description ?? body.message, body.debug_id && `debug_id ${body.debug_id}`].filter(Boolean).join(" ");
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

// The capture a refund belongs to, from the refund's "up" link.
export function refundCaptureId(refund: { links?: { rel: string; href: string }[] }): string | null {
  const up = refund.links?.find((l) => l.rel === "up")?.href;
  return up?.match(/\/captures\/([^/?]+)/)?.[1] ?? null;
}
