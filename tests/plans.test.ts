import { test } from "node:test";
import assert from "node:assert/strict";
import { TRIAL_LIMITS, currentTier, hasCreatorPlan, isNewAccount, hasProPlan, platformFeePercent, priceLabel, trialDaysLeft, yearlySaving } from "../src/lib/plans.ts";

const now = Date.parse("2026-11-04T12:00:00Z");
const day = 86_400_000;
const base = { is_admin: false, plan: "free", plan_status: "none", plan_current_period_end: null as string | null, trial_ends_at: null as string | null };
const iso = (ms: number) => new Date(ms).toISOString();

test("trial is Creator-level (selling, no Pro tools), then the store goes offline", () => {
  const trial = { ...base, trial_ends_at: iso(now + 3 * day) };
  assert.equal(currentTier(trial, now), "trial");
  assert.ok(hasCreatorPlan(trial, now) && !hasProPlan(trial, now));
  assert.deepEqual(TRIAL_LIMITS, { pages: 1, leadMagnets: 1 });
  assert.equal(trialDaysLeft(trial, now), 3);
  assert.equal(trialDaysLeft({ ...base, trial_ends_at: iso(now + 2 * 3600_000) }, now), 1);
  const over = { ...base, trial_ends_at: iso(now - 1000) };
  assert.equal(currentTier(over, now), "none");
  assert.ok(!hasCreatorPlan(over, now) && !hasProPlan(over, now));
  assert.equal(trialDaysLeft(over, now), null);
});

test("Creator has selling features but not AutoDM; Pro has both", () => {
  const creator = { ...base, plan: "creator", plan_status: "active", plan_current_period_end: iso(now + 10 * day) };
  assert.equal(currentTier(creator, now), "creator");
  assert.ok(hasCreatorPlan(creator, now) && !hasProPlan(creator, now));
  const pro = { ...creator, plan: "pro" };
  assert.equal(currentTier(pro, now), "pro");
  assert.ok(hasCreatorPlan(pro, now) && hasProPlan(pro, now));
});

test("a paid plan wins over a trial and has a 3-day grace period", () => {
  assert.equal(currentTier({ ...base, plan: "creator", plan_status: "active", trial_ends_at: iso(now + day) }, now), "creator");
  const lapsed = (days: number) => ({ ...base, plan: "pro", plan_status: "past_due", plan_current_period_end: iso(now - days * day) });
  assert.equal(currentTier(lapsed(2), now), "pro");
  assert.equal(currentTier(lapsed(4), now), "none");
  assert.equal(currentTier({ ...base, plan: "pro", plan_status: "cancelled", plan_current_period_end: iso(now + day) }, now), "none");
});

test("lifetime (no period end) stays Creator; admins count as Pro", () => {
  assert.equal(currentTier({ ...base, plan: "creator", plan_status: "active" }, now), "creator");
  assert.equal(currentTier({ ...base, is_admin: true }, now), "pro");
});

test("0% platform fee unless a custom deal sets one", () => {
  assert.equal(platformFeePercent({ commission_bps: null }), 0);
  assert.equal(platformFeePercent({}), 0);
  assert.equal(platformFeePercent({ commission_bps: 150 }), 1.5);
});

test("prices: yearly is 10 months", () => {
  assert.equal(priceLabel("creator", "month"), "$9");
  assert.equal(priceLabel("creator", "year"), "$90");
  assert.equal(priceLabel("pro", "month"), "$29");
  assert.equal(priceLabel("pro", "year"), "$290");
  assert.equal(yearlySaving("creator"), "$18");
  assert.equal(yearlySaving("pro"), "$58");
});

test("hard paywall: a new account has no plan until it pays", () => {
  assert.equal(currentTier(base, now), "none");
  assert.equal(isNewAccount(base), true);
  assert.equal(isNewAccount({ ...base, plan_status: "created" }), true); // abandoned checkout
  assert.equal(isNewAccount({ ...base, trial_ends_at: iso(now - day) }), false); // old trial ended
  assert.equal(isNewAccount({ ...base, plan_status: "expired" }), false); // plan ended
  assert.equal(isNewAccount({ ...base, is_admin: true }), false);
});

test("upgrade quote: prorated difference in whole dollars, at least $1", async () => {
  const { upgradeQuote } = await import("../src/lib/plans.ts");
  const in15 = new Date(now + 15 * day);
  assert.deepEqual(upgradeQuote("month", in15, now), { paise: 1000, daysLeft: 15 }); // ($29-$9) × 15/30 = $10
  assert.deepEqual(upgradeQuote("month", new Date(now + 30 * day), now), { paise: 2000, daysLeft: 30 });
  assert.equal(upgradeQuote("month", new Date(now + 3600_000), now).paise, 100); // 3 cents → $1
  assert.equal(upgradeQuote("month", new Date(now - day), now).paise, 100); // floor $1
  assert.equal(upgradeQuote("month", new Date(now + 40 * day), now).paise, 2000); // capped at a full period
  assert.equal(upgradeQuote("year", new Date(now + 73 * day), now).paise, 4000); // ($290-$90) × 73/365 = $40
});

test("upgrade quote: free while the Creator plan hasn't been charged (trial)", async () => {
  const { upgradeQuote, inUnpaidTrial } = await import("../src/lib/plans.ts");
  assert.deepEqual(upgradeQuote("year", new Date(now + 7 * day), now, true), { paise: 0, daysLeft: 7 });
  assert.equal(inUnpaidTrial({ trial_ends_at: new Date(now + day).toISOString() }, now), true);
  assert.equal(inUnpaidTrial({ trial_ends_at: new Date(now - day).toISOString() }, now), false);
  assert.equal(inUnpaidTrial({ trial_ends_at: null }, now), false);
});

test("plan provider and rupee prices for creators in India", async () => {
  const { planProvider, planCurrency, subscriptionProvider, priceLabel, yearlySaving, upgradeQuote } = await import("../src/lib/plans.ts");
  assert.equal(planProvider({ residence_country: "IN" }), "cashfree");
  assert.equal(planProvider({ residence_country: "US" }), "paypal");
  assert.equal(planProvider({ residence_country: null }), "paypal");
  assert.equal(planCurrency({ residence_country: "IN" }), "INR");
  assert.equal(subscriptionProvider("cfsub_a1b2c3d4_k9x"), "cashfree");
  assert.equal(subscriptionProvider("cfup_a1b2c3d4_k9x"), "cashfree");
  assert.equal(subscriptionProvider("I-DP046DDENVR9"), "paypal");
  assert.equal(priceLabel("creator", "month", "INR"), "₹799");
  assert.equal(priceLabel("pro", "year", "INR"), "₹19,990");
  assert.equal(priceLabel("pro", "month"), "$29");
  assert.equal(yearlySaving("creator", "INR"), "₹1,598");
  // (₹1,999 - ₹799) × 15/30 = ₹600
  assert.equal(upgradeQuote("month", new Date(now + 15 * day), now, false, "INR").paise, 60000);
});

test("Cashfree plan ids map to our plans and back", async () => {
  const { cashfreePlanId, cashfreePlanFor } = await import("../src/lib/plans.ts");
  assert.equal(cashfreePlanId("pro", "month"), "reviewlabs_pro_monthly");
  assert.equal(cashfreePlanId("creator", "year"), "reviewlabs_creator_yearly");
  for (const tier of ["creator", "pro"] as const) for (const interval of ["month", "year"] as const) assert.deepEqual(cashfreePlanFor(cashfreePlanId(tier, interval)), { tier, interval });
  assert.equal(cashfreePlanFor("plan_12345"), null);
  assert.equal(cashfreePlanFor(null), null);
});
