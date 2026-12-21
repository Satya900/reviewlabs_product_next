// Sets up Cashfree for Reviewlabs: the four plan prices for creators in India.
// Plan ids are fixed (reviewlabs_<tier>_<monthly|yearly>, see src/lib/cashfree.ts),
// so there's nothing to copy into Cloudflare. Safe to run again: plans that
// already exist are left alone. Run once with sandbox keys and once with
// production keys:
//
//   node --env-file=.env.cashfree scripts/setup-cashfree.mjs
//
// The file holds CASHFREE_ENV (sandbox or production), CASHFREE_APP_ID and
// CASHFREE_SECRET_KEY. Nothing secret is printed.

// Rupees, GST included; yearly = 10 months. A monthly Creator mandate allows
// up to the Pro price, so a creator can upgrade without a new mandate (Cashfree
// can only move a subscription to a plan within its original maximum). Yearly
// stays at its own price: mandates over ₹15,000 need Cashfree to enable AFA.
const PLANS = [
  { id: "reviewlabs_creator_monthly", name: "Reviewlabs Creator (monthly)", unit: "MONTH", amount: 799, max: 1999, cycles: 120 },
  { id: "reviewlabs_creator_yearly", name: "Reviewlabs Creator (yearly)", unit: "YEAR", amount: 7990, max: 7990, cycles: 10 },
  { id: "reviewlabs_pro_monthly", name: "Reviewlabs Pro (monthly)", unit: "MONTH", amount: 1999, max: 1999, cycles: 120 },
  { id: "reviewlabs_pro_yearly", name: "Reviewlabs Pro (yearly)", unit: "YEAR", amount: 19990, max: 19990, cycles: 10 },
];

const production = process.env.CASHFREE_ENV === "production";
const base = production ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";
const appId = process.env.CASHFREE_APP_ID;
const secret = process.env.CASHFREE_SECRET_KEY;
if (!appId || !secret) {
  console.error("Set CASHFREE_APP_ID and CASHFREE_SECRET_KEY (and CASHFREE_ENV=production for production).");
  process.exit(1);
}

async function call(method, path, body) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { "x-client-id": appId, "x-client-secret": secret, "x-api-version": "2026-01-01", "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json().catch(() => ({})) };
}

console.log(`Cashfree ${production ? "PRODUCTION" : "sandbox"}`);
let failed = false;
for (const p of PLANS) {
  const existing = await call("GET", `/plans/${p.id}`);
  if (existing.status === 401 || existing.status === 403) {
    console.error(`Cashfree refused the keys (HTTP ${existing.status}). Check the app ID, secret key and CASHFREE_ENV.`);
    process.exit(1);
  }
  if (existing.status === 200) {
    const d = existing.data;
    console.log(`= ${p.id}: exists (₹${d.plan_recurring_amount}, max ₹${d.plan_max_amount}, ${d.plan_status})`);
    continue;
  }
  const created = await call("POST", "/plans", {
    plan_id: p.id,
    plan_name: p.name,
    plan_type: "PERIODIC",
    plan_currency: "INR",
    plan_recurring_amount: p.amount,
    plan_max_amount: p.max,
    plan_max_cycles: p.cycles,
    plan_intervals: 1,
    plan_interval_type: p.unit,
    plan_note: "GST included",
  });
  if (created.status === 200) console.log(`+ ${p.id}: created (₹${p.amount}, max ₹${p.max})`);
  else {
    failed = true;
    console.error(`! ${p.id}: HTTP ${created.status} ${created.data.code ?? ""} ${created.data.message ?? ""}`);
  }
}
process.exit(failed ? 1 : 0);
