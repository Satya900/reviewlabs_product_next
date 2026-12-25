import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { emailInvoicesSoon } from "@/lib/invoices";
import { planPrices, type PlanCurrency } from "@/lib/plans";
import { cancelSubscription, getSubscription, noteValue, subscriptionPayments, type RazorpaySubscription } from "@/lib/razorpay";

// Plan billing through Razorpay subscriptions, in rupees for creators in India
// and in US dollars for everyone else. Razorpay is the source of truth:
// Checkout, the webhook and the reconcile job all call syncRazorpaySubscription.

const toIso = (unix?: number | null) => (unix ? new Date(unix * 1000).toISOString() : null);
const tierOf = (sub: RazorpaySubscription): "creator" | "pro" => (noteValue(sub, "tier") === "pro" ? "pro" : "creator");
const intervalOf = (sub: RazorpaySubscription): "month" | "year" => (noteValue(sub, "interval") === "year" ? "year" : "month");
// Subscriptions from before US dollar plans have no currency note: rupees.
const currencyOf = (sub: RazorpaySubscription): PlanCurrency => (noteValue(sub, "currency") === "USD" ? "USD" : "INR");
const dateFmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

type Owner = { id: string; subscription_id: string | null; pending_subscription_id: string | null; plan_status: string; plan_current_period_end: string | null };

async function ownerOf(subscriptionId: string): Promise<Owner | null> {
  const { data } = await createAdminClient()
    .from("profiles")
    .select("id, subscription_id, pending_subscription_id, plan_status, plan_current_period_end")
    .or(`subscription_id.eq.${subscriptionId},pending_subscription_id.eq.${subscriptionId}`)
    .maybeSingle<Owner>();
  return data;
}

// Records one plan payment. Idempotent by Razorpay's payment id; the database
// issues the tax invoice with it.
type PlanPayment = { id: string; amount: number; currency?: string; status: string; created_at?: number };

export async function recordRazorpayPlanPayment(sub: RazorpaySubscription, payment: PlanPayment) {
  if (payment.status !== "captured" && payment.status !== "authorized") return;
  // Subscribed (or upgraded) during the trial: billing starts when the trial
  // ends, so the payment Checkout returns is Razorpay's autopay authorisation
  // (refunded by Razorpay), not a plan payment. The first real charge comes
  // later through the subscription.charged webhook.
  if (noteValue(sub, "after_trial") === "yes" && sub.start_at && sub.start_at * 1000 > Date.now()) return;
  const owner = await ownerOf(sub.id);
  if (!owner) return;
  // An upgrade's upfront part isn't a plan price; say what it was for.
  const currency = payment.currency === "USD" || payment.currency === "INR" ? payment.currency : currencyOf(sub);
  const regular = payment.amount === planPrices(currency)[tierOf(sub)][intervalOf(sub)];
  const { error } = await createAdminClient().from("subscription_payments").upsert(
    {
      creator_id: owner.id,
      subscription_id: sub.id,
      payment_id: payment.id,
      amount_paise: payment.amount,
      currency,
      status: payment.status,
      test: env.razorpayKeyId().startsWith("rzp_test_"), // no invoice for test-mode money
      period_end: toIso(sub.current_end ?? sub.start_at),
      description:
        noteValue(sub, "upgrade") === "yes" && !regular
          ? `Reviewlabs upgrade to Pro, prorated${sub.start_at ? ` until ${dateFmt.format(new Date(sub.start_at * 1000))}` : ""}`
          : null,
      raw: payment,
      ...(payment.created_at ? { created_at: new Date(payment.created_at * 1000).toISOString() } : {}),
    },
    { onConflict: "payment_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(`record plan payment ${payment.id}: ${error.message}`);
  emailInvoicesSoon();
}

// An upgrade's Pro subscription is authorised (the upfront part, if any, is
// paid): switch to Pro now, make it the creator's subscription and stop the
// Creator subscription renewing. Idempotent.
async function completeUpgrade(sub: RazorpaySubscription, owner: Owner) {
  const { data: switched } = await createAdminClient()
    .from("profiles")
    .update({
      plan: "pro",
      plan_status: "active",
      plan_interval: intervalOf(sub),
      plan_current_period_end: toIso(sub.start_at ?? sub.current_end),
      subscription_id: sub.id,
      pending_subscription_id: null,
    })
    .eq("id", owner.id)
    .eq("pending_subscription_id", sub.id)
    .select("id");
  try {
    for (const payment of await subscriptionPayments(sub.id)) await recordRazorpayPlanPayment(sub, payment);
  } catch (e) {
    console.error(`[billing] upgrade payment for ${sub.id}:`, (e as Error).message);
  }
  if (switched?.length && owner.subscription_id && owner.subscription_id !== sub.id) {
    try {
      // Straight away if the Creator subscription hasn't charged yet (trial), else at cycle end.
      const old = await getSubscription(owner.subscription_id);
      await cancelSubscription(owner.subscription_id, old.status === "active");
    } catch (e) {
      console.error(`[billing] cancel ${owner.subscription_id} after upgrade:`, (e as Error).message);
    }
  }
}

// Applies a subscription's current state to the creator who owns it. Events
// for a subscription the creator has since replaced are ignored.
export async function syncRazorpaySubscription(sub: RazorpaySubscription, payment?: PlanPayment | null) {
  const owner = await ownerOf(sub.id);
  if (!owner) return;
  const admin = createAdminClient();

  if (owner.pending_subscription_id === sub.id) {
    if (sub.status === "authenticated" || sub.status === "active") await completeUpgrade(sub, owner);
    else if (["cancelled", "expired", "halted", "completed"].includes(sub.status)) {
      await admin.from("profiles").update({ pending_subscription_id: null }).eq("id", owner.id).eq("pending_subscription_id", sub.id);
    }
    return;
  }

  if (payment) await recordRazorpayPlanPayment(sub, payment);

  switch (sub.status) {
    case "active":
      await admin
        .from("profiles")
        .update({
          plan: tierOf(sub),
          plan_interval: intervalOf(sub),
          plan_status: owner.plan_status === "cancelling" ? "cancelling" : "active",
          plan_current_period_end: toIso(sub.current_end),
        })
        .eq("id", owner.id);
      return;
    case "authenticated": {
      // Autopay is set up and billing starts at start_at (subscribed during
      // the trial). The plan runs until then.
      if (!sub.start_at || sub.start_at * 1000 <= Date.now()) return;
      await admin
        .from("profiles")
        .update({
          plan: tierOf(sub),
          plan_interval: intervalOf(sub),
          plan_status: owner.plan_status === "cancelling" ? "cancelling" : "active",
          plan_current_period_end: toIso(sub.start_at),
        })
        .eq("id", owner.id);
      return;
    }
    case "pending":
      // Razorpay is retrying the renewal; access continues through the grace period.
      await admin.from("profiles").update({ plan_status: "past_due" }).eq("id", owner.id);
      return;
    case "cancelled": {
      const until = owner.plan_current_period_end ? new Date(owner.plan_current_period_end).getTime() : 0;
      if (owner.plan_status === "cancelling" && until > Date.now()) return;
      await admin.rpc("downgrade_to_free", { p_creator_id: owner.id, p_status: "cancelled" });
      return;
    }
    case "halted":
    case "completed":
    case "expired":
      await admin.rpc("downgrade_to_free", { p_creator_id: owner.id, p_status: sub.status === "completed" ? "expired" : sub.status });
      return;
    default:
      return; // created: not authorised in Checkout yet
  }
}

// For the reconcile job: the subscription's real state plus any charge whose
// webhook never arrived (recording is idempotent).
export async function reconcileRazorpaySubscription(subscriptionId: string): Promise<RazorpaySubscription> {
  const sub = await getSubscription(subscriptionId);
  if (sub.status === "active" || sub.status === "pending") {
    for (const payment of await subscriptionPayments(sub.id)) await recordRazorpayPlanPayment(sub, payment);
  }
  await syncRazorpaySubscription(sub);
  return sub;
}
