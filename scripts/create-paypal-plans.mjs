// Creates the Reviewlabs product and the four plan prices in PayPal, and prints
// the env lines to set in Cloudflare. Run once with sandbox keys and once with
// live keys:
//
//   PAYPAL_ENV=sandbox NEXT_PUBLIC_PAYPAL_CLIENT_ID=… PAYPAL_CLIENT_SECRET=… node scripts/create-paypal-plans.mjs
//
// Prices in US dollars; yearly = 10 months.
const PLANS = [
  { key: "CREATOR_MONTHLY", name: "Reviewlabs Creator (monthly)", unit: "MONTH", price: "9.00" },
  { key: "CREATOR_YEARLY", name: "Reviewlabs Creator (yearly)", unit: "YEAR", price: "90.00" },
  { key: "PRO_MONTHLY", name: "Reviewlabs Pro (monthly)", unit: "MONTH", price: "29.00" },
  { key: "PRO_YEARLY", name: "Reviewlabs Pro (yearly)", unit: "YEAR", price: "290.00" },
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
if (!tokenRes.ok) throw new Error(`token: HTTP ${tokenRes.status}`);
const { access_token } = await tokenRes.json();

async function post(path, body) {
  const res = await fetch(`${base}${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json", prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(`${path}: HTTP ${res.status} ${JSON.stringify(data)}`);
  return data;
}

const product = await post("/v1/catalogs/products", { name: "Reviewlabs", type: "SERVICE", category: "SOFTWARE", home_url: "https://reviewlabs.space" });
console.log(`# PayPal ${live ? "live" : "sandbox"} plans (product ${product.id})`);
for (const p of PLANS) {
  const plan = await post("/v1/billing/plans", {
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
