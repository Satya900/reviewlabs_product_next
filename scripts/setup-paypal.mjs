// Sets up PayPal for Reviewlabs: the webhook and the four plan prices.
// Prints the env lines to set in Cloudflare (ids only, nothing secret). Safe to
// run again: an existing webhook for the same URL is reused, and plans are
// only created when PAYPAL_PLAN_* aren't set yet. Run once with sandbox keys
// and once with live keys:
//
//   node --env-file=.env.paypal scripts/setup-paypal.mjs
//
// The file holds PAYPAL_ENV (sandbox or live), NEXT_PUBLIC_PAYPAL_CLIENT_ID and
// PAYPAL_CLIENT_SECRET. APP_URL overrides https://reviewlabs.space.
const APP_URL = process.env.APP_URL ?? "https://reviewlabs.space";

// Prices in US dollars; yearly = 10 months.
const PLANS = [
  { key: "CREATOR_MONTHLY", name: "Reviewlabs Creator (monthly)", unit: "MONTH", price: "9.00" },
  { key: "CREATOR_YEARLY", name: "Reviewlabs Creator (yearly)", unit: "YEAR", price: "90.00" },
  { key: "PRO_MONTHLY", name: "Reviewlabs Pro (monthly)", unit: "MONTH", price: "29.00" },
  { key: "PRO_YEARLY", name: "Reviewlabs Pro (yearly)", unit: "YEAR", price: "290.00" },
];

// What src/app/api/webhooks/paypal handles.
const EVENTS = [
  "PAYMENT.CAPTURE.COMPLETED",
  "PAYMENT.CAPTURE.DENIED",
  "PAYMENT.CAPTURE.REFUNDED",
  "PAYMENT.CAPTURE.REVERSED",
  "PAYMENT.SALE.COMPLETED",
  "BILLING.SUBSCRIPTION.ACTIVATED",
  "BILLING.SUBSCRIPTION.UPDATED",
  "BILLING.SUBSCRIPTION.RE-ACTIVATED",
  "BILLING.SUBSCRIPTION.SUSPENDED",
  "BILLING.SUBSCRIPTION.CANCELLED",
  "BILLING.SUBSCRIPTION.EXPIRED",
  "BILLING.SUBSCRIPTION.PAYMENT.FAILED",
];

const live = process.env.PAYPAL_ENV === "live";
const base = live ? "https://api-m.paypal.com" : "https://api-m.sandbox.paypal.com";
const id = process.env.NEXT_PUBLIC_PAYPAL_CLIENT_ID;
const secret = process.env.PAYPAL_CLIENT_SECRET;
if (!id || !secret) {
  console.error("Set NEXT_PUBLIC_PAYPAL_CLIENT_ID and PAYPAL_CLIENT_SECRET (and PAYPAL_ENV=live for live).");
  process.exit(1);
}

const tokenRes = await fetch(`${base}/v1/oauth2/token`, {
  method: "POST",
  headers: { authorization: `Basic ${btoa(`${id}:${secret}`)}`, "content-type": "application/x-www-form-urlencoded" },
  body: "grant_type=client_credentials",
});
if (!tokenRes.ok) {
  console.error(`PayPal refused the keys (HTTP ${tokenRes.status}). Check the client ID, secret and PAYPAL_ENV.`);
  process.exit(1);
}
const { access_token } = await tokenRes.json();

async function call(method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json", prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${JSON.stringify(data)}`);
  return data;
}

console.log(`# PayPal ${live ? "live" : "sandbox"} setup for ${APP_URL}`);
console.log(`PAYPAL_ENV=${live ? "live" : "sandbox"}`);

// ---------------------------------------------------------------- webhook
const url = `${APP_URL}/api/webhooks/paypal`;
const { webhooks = [] } = await call("GET", "/v1/notifications/webhooks");
let hook = webhooks.find((w) => w.url === url);
if (hook) {
  // Make sure it listens for everything we handle.
  await call("PATCH", `/v1/notifications/webhooks/${hook.id}`, [
    { op: "replace", path: "/event_types", value: EVENTS.map((name) => ({ name })) },
  ]);
} else {
  hook = await call("POST", "/v1/notifications/webhooks", { url, event_types: EVENTS.map((name) => ({ name })) });
}
console.log(`PAYPAL_WEBHOOK_ID=${hook.id}`);

// ---------------------------------------------------------------- plans
if (PLANS.every((p) => process.env[`PAYPAL_PLAN_${p.key}_ID`])) {
  for (const p of PLANS) console.log(`PAYPAL_PLAN_${p.key}_ID=${process.env[`PAYPAL_PLAN_${p.key}_ID`]}`);
} else {
  const product = await call("POST", "/v1/catalogs/products", { name: "Reviewlabs", type: "SERVICE", category: "SOFTWARE", home_url: APP_URL });
  for (const p of PLANS) {
    const plan = await call("POST", "/v1/billing/plans", {
      product_id: product.id,
      name: p.name,
      status: "ACTIVE",
      billing_cycles: [
        { frequency: { interval_unit: p.unit, interval_count: 1 }, tenure_type: "REGULAR", sequence: 1, total_cycles: 0, pricing_scheme: { fixed_price: { value: p.price, currency_code: "USD" } } },
      ],
      // Up to 3 failed renewals before PayPal suspends the subscription.
      payment_preferences: { auto_bill_outstanding: true, payment_failure_threshold: 3 },
    });
    console.log(`PAYPAL_PLAN_${p.key}_ID=${plan.id}`);
  }
}
