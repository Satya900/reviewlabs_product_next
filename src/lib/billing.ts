import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { emailInvoicesSoon } from "@/lib/invoices";
import { decimalStringToMinor } from "@/lib/money";
import { cancelSubscription, getSubscription, subscriptionTransactions, type PayPalSubscription } from "@/lib/paypal";
import { PLAN_PRICES, type Interval, type Tier } from "@/lib/plans";

// Plan billing with PayPal subscriptions. PayPal is the source of truth: the
// return from PayPal's approval page, the webhook and the reconcile job all
// call syncSubscription with a freshly fetched subscription.

const PLANS: { tier: Tier; interval: Interval }[] = [
  { tier: "creator", interval: "month" },
  { tier: "creator", interval: "year" },
  { tier: "pro", interval: "month" },
  { tier: "pro", interval: "year" },
];

// Which of our plans a PayPal plan id is, or null for one we don't know.
export function planFor(planId: string): { tier: Tier; interval: Interval } | null {
  return PLANS.find((p) => process.env[`PAYPAL_PLAN_${p.tier.toUpperCase()}_${p.interval === "year" ? "YEARLY" : "MONTHLY"}_ID`] === planId) ?? null;
}

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

type Owner = { id: string; subscription_id: string | null; pending_subscription_id: string | null; plan_status: string; plan_current_period_end: string | null };

// The creator whose current subscription this is, or whose pending upgrade it is.
async function ownerOf(subscriptionId: string): Promise<Owner | null> {
  const { data } = await createAdminClient()
    .from("profiles")
    .select("id, subscription_id, pending_subscription_id, plan_status, plan_current_period_end")
    .or(`subscription_id.eq.${subscriptionId},pending_subscription_id.eq.${subscriptionId}`)
    .maybeSingle<Owner>();
  return data;
}

// The end of what has been paid for: the next charge, or the start of billing
// when it hasn't started yet (subscribed during the trial, or an upgrade).
function paidUntil(sub: PayPalSubscription): string | null {
  return sub.billing_info?.next_billing_time ?? sub.start_time ?? null;
}

// Records one plan payment. Idempotent by PayPal's transaction id; the
// database issues the invoice with it.
export async function recordPlanPayment(
  sub: PayPalSubscription,
  payment: { id: string; amountMinor: number; currency: string; time: string },
  creatorId?: string,
) {
  const owner = creatorId ?? (await ownerOf(sub.id))?.id;
  if (!owner) return;
  const plan = planFor(sub.plan_id);
  // An amount that isn't the plan price is an upgrade's prorated part.
  const regular = plan && PLAN_PRICES[plan.tier][plan.interval] === payment.amountMinor;
  const until = paidUntil(sub);
  const { error } = await createAdminClient().from("subscription_payments").upsert(
    {
      creator_id: owner,
      subscription_id: sub.id,
      payment_id: payment.id,
      amount_paise: payment.amountMinor,
      currency: payment.currency,
      status: "captured",
      test: env.paypalEnv() === "sandbox", // no GST invoice for sandbox money
      period_end: until,
      description: regular || !plan ? null : `Reviewlabs upgrade to Pro, prorated${sub.start_time ? ` until ${dateFmt.format(new Date(sub.start_time))}` : ""}`,
      raw: payment,
      created_at: payment.time,
    },
    { onConflict: "payment_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(`record plan payment ${payment.id}: ${error.message}`);
  emailInvoicesSoon();
}

// Completed payments on a subscription since `from` (renewals whose webhook
// never arrived, or the first charge on return from PayPal).
export async function syncPlanPayments(sub: PayPalSubscription, from: Date) {
  const owner = await ownerOf(sub.id);
  if (!owner) return;
  for (const t of await subscriptionTransactions(sub.id, from)) {
    const amountMinor = decimalStringToMinor(t.amount_with_breakdown.gross_amount.value);
    if (t.status !== "COMPLETED" || !amountMinor) continue;
    await recordPlanPayment(sub, { id: t.id, amountMinor, currency: t.amount_with_breakdown.gross_amount.currency_code, time: t.time }, owner.id);
  }
}

// An upgrade's Pro subscription is approved (the prorated part is paid):
// switch the creator to Pro now and stop the Creator subscription renewing.
// Idempotent: the return page, the webhook and reconcile may all call it.
async function completeUpgrade(sub: PayPalSubscription, owner: Owner) {
  const plan = planFor(sub.plan_id);
  const { data: switched } = await createAdminClient()
    .from("profiles")
    .update({
      plan: "pro",
      plan_status: "active",
      plan_interval: plan?.interval ?? "month",
      plan_current_period_end: paidUntil(sub),
      subscription_id: sub.id,
      pending_subscription_id: null,
    })
    .eq("id", owner.id)
    .eq("pending_subscription_id", sub.id)
    .select("id");
  if (switched?.length && owner.subscription_id && owner.subscription_id !== sub.id) {
    try {
      await cancelSubscription(owner.subscription_id, "Upgraded to Pro");
    } catch (e) {
      console.error(`[billing] cancel ${owner.subscription_id} after upgrade:`, (e as Error).message);
    }
  }
}

// Applies a subscription's current state to the creator who owns it. Events
// for an old subscription the creator has since replaced are ignored.
export async function syncSubscription(sub: PayPalSubscription) {
  const owner = await ownerOf(sub.id);
  if (!owner) return;
  const admin = createAdminClient();
  const plan = planFor(sub.plan_id);

  // A pending upgrade completes once approved; abandoned ones are cleared.
  if (owner.pending_subscription_id === sub.id) {
    if (sub.status === "ACTIVE" || sub.status === "APPROVED") await completeUpgrade(sub, owner);
    else if (sub.status !== "APPROVAL_PENDING") {
      await admin.from("profiles").update({ pending_subscription_id: null }).eq("id", owner.id).eq("pending_subscription_id", sub.id);
    }
    return;
  }
  if (!plan) {
    console.error(`[billing] subscription ${sub.id} is on unknown plan ${sub.plan_id}`);
    return;
  }

  switch (sub.status) {
    case "ACTIVE":
    case "APPROVED": // approved, billing starts later (subscribed during the trial)
      await admin
        .from("profiles")
        .update({
          plan: plan.tier,
          plan_interval: plan.interval,
          // Keep "cancelling" if they already asked to cancel at period end.
          plan_status: owner.plan_status === "cancelling" ? "cancelling" : "active",
          plan_current_period_end: paidUntil(sub),
        })
        .eq("id", owner.id);
      return;
    case "SUSPENDED":
      // Renewal failed too often; PayPal stops retrying. Access continues
      // through the grace period after the paid time (plans.ts).
      await admin.from("profiles").update({ plan_status: "past_due" }).eq("id", owner.id);
      return;
    case "CANCELLED": {
      // Cancelled before the paid time ran out: keep the plan until then; the
      // reconcile job ends it afterwards.
      const until = owner.plan_current_period_end ? new Date(owner.plan_current_period_end).getTime() : 0;
      if (owner.plan_status === "cancelling" && until > Date.now()) return;
      await admin.rpc("downgrade_to_free", { p_creator_id: owner.id, p_status: "cancelled" });
      return;
    }
    case "EXPIRED":
      await admin.rpc("downgrade_to_free", { p_creator_id: owner.id, p_status: "expired" });
      return;
    default:
      return; // APPROVAL_PENDING: they haven't approved it on PayPal yet
  }
}

export async function fetchAndSync(subscriptionId: string): Promise<PayPalSubscription> {
  const sub = await getSubscription(subscriptionId);
  await syncSubscription(sub);
  return sub;
}

export const billingReturnUrl = () => `${env.appUrl()}/api/billing/return`;
