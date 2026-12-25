// Creates the four US dollar subscription plans in Razorpay (Creator $9/$90,
// Pro $29/$290, as in src/lib/site.ts) and prints the env lines for their ids.
// Run once per Razorpay mode (test keys, then live keys):
//
//   node --env-file=.env.razorpay-live scripts/create-razorpay-usd-plans.mjs
//
// Plan ids aren't secret; the keys are only read from the env file.
const keyId = process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID;
const keySecret = process.env.RAZORPAY_KEY_SECRET;
if (!keyId || !keySecret) {
  console.error("Set NEXT_PUBLIC_RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (pass the env file with --env-file).");
  process.exit(1);
}

const plans = [
  { env: "RAZORPAY_PLAN_CREATOR_MONTHLY_USD_ID", name: "Reviewlabs Creator (monthly)", period: "monthly", amount: 900 },
  { env: "RAZORPAY_PLAN_CREATOR_YEARLY_USD_ID", name: "Reviewlabs Creator (yearly)", period: "yearly", amount: 9000 },
  { env: "RAZORPAY_PLAN_PRO_MONTHLY_USD_ID", name: "Reviewlabs Pro (monthly)", period: "monthly", amount: 2900 },
  { env: "RAZORPAY_PLAN_PRO_YEARLY_USD_ID", name: "Reviewlabs Pro (yearly)", period: "yearly", amount: 29000 },
];

const auth = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;
console.log(`# Razorpay ${keyId.startsWith("rzp_live_") ? "live" : "test"} mode`);
for (const plan of plans) {
  const res = await fetch("https://api.razorpay.com/v1/plans", {
    method: "POST",
    headers: { authorization: auth, "content-type": "application/json" },
    body: JSON.stringify({
      period: plan.period,
      interval: 1,
      item: { name: plan.name, amount: plan.amount, currency: "USD", description: "Reviewlabs plan, billed in US dollars" },
      notes: { product: "reviewlabs_plan" },
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    console.error(`${plan.env}: Razorpay refused it (HTTP ${res.status}) ${data.error?.description ?? ""}`);
    process.exit(1);
  }
  console.log(`${plan.env}=${data.id}`);
}
