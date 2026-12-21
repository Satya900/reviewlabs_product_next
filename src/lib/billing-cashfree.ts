import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { emailInvoicesSoon } from "@/lib/invoices";
import { CASHFREE_UPGRADE_PREFIX, cashfreePlanFor, cashfreePlanId, type Interval, type Tier } from "@/lib/plans";
import {
  getOrder,
  getSubscription,
  manageSubscription,
  orderPayments,
  subscriptionPayments,
  type CashfreeSubscription,
  type CashfreeSubscriptionPayment,
} from "@/lib/cashfree";

// Plan billing in rupees through Cashfree, for creators in India. The same
// model as PayPal plans (billing.ts): Cashfree is the source of truth, and the
// return from checkout, the webhook and the reconcile job all call
// syncCashfreeSubscription with a freshly fetched subscription.
//
// A subscription is authorised with ₹1 (refunded) and charges automatically
// from subscription_first_charge_time: the end of the trial, or a day after
// subscribing. Creator → Pro pays the prorated part as a one-time order
// ("cfup_…", kept in pending_subscription_id), then moves the subscription to
// the Pro plan.

const dateFmt = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

const planOf = (sub: CashfreeSubscription) =>
  cashfreePlanFor(sub.plan_details?.plan_id) ?? {
    tier: (sub.subscription_tags?.tier === "pro" ? "pro" : "creator") as Tier,
    interval: (sub.subscription_tags?.interval === "year" ? "year" : "month") as Interval,
  };

// The end of what has been paid for: the next scheduled charge (before the
// first charge, that's the end of the trial).
export function cashfreePaidUntil(sub: CashfreeSubscription): string | null {
  const at = sub.next_schedule_date ?? sub.subscription_first_charge_time;
  return at ? new Date(at).toISOString() : null;
}

type Owner = { id: string; plan: string; subscription_id: string | null; pending_subscription_id: string | null; plan_status: string; plan_current_period_end: string | null };

async function ownerBy(column: "subscription_id" | "pending_subscription_id", id: string): Promise<Owner | null> {
  const { data } = await createAdminClient()
    .from("profiles")
    .select("id, plan, subscription_id, pending_subscription_id, plan_status, plan_current_period_end")
    .eq(column, id)
    .maybeSingle<Owner>();
  return data;
}

const isTest = () => env.cashfreeEnv() === "sandbox";
const paise = (rupees: number) => Math.round(rupees * 100);

// Records one plan charge. Idempotent by Cashfree's payment id; the database
// issues the GST invoice with it. The ₹1 authorisation isn't a plan payment.
export async function recordCashfreePlanPayment(sub: CashfreeSubscription, payment: CashfreeSubscriptionPayment, creatorId: string) {
  if (payment.payment_type !== "CHARGE" || payment.payment_status !== "SUCCESS") return;
  const { error } = await createAdminClient().from("subscription_payments").upsert(
    {
      creator_id: creatorId,
      subscription_id: sub.subscription_id,
      payment_id: `cf_${payment.cf_payment_id ?? payment.payment_id}`,
      amount_paise: paise(payment.payment_amount),
      currency: "INR",
      status: "captured",
      period_end: cashfreePaidUntil(sub),
      raw: payment,
      test: isTest(),
      ...(payment.payment_initiated_date ? { created_at: new Date(payment.payment_initiated_date).toISOString() } : {}),
    },
    { onConflict: "payment_id", ignoreDuplicates: true },
  );
  if (error) throw new Error(`record plan payment ${payment.payment_id}: ${error.message}`);
  emailInvoicesSoon();
}

// Applies a subscription's current state to the creator who owns it. Events
// for a subscription the creator has since replaced are ignored.
export async function syncCashfreeSubscription(sub: CashfreeSubscription, payment?: CashfreeSubscriptionPayment | null) {
  const owner = await ownerBy("subscription_id", sub.subscription_id);
  if (!owner) return;
  const admin = createAdminClient();
  if (payment) await recordCashfreePlanPayment(sub, payment, owner.id);

  // Paid for Pro but the move to the Pro plan is still being retried: stay on Pro.
  const plan = planOf(sub);
  const tier: Tier = owner.plan === "pro" && owner.pending_subscription_id?.startsWith(CASHFREE_UPGRADE_PREFIX) ? "pro" : plan.tier;

  switch (sub.subscription_status) {
    case "ACTIVE":
    case "BANK_APPROVAL_PENDING":
      await admin
        .from("profiles")
        .update({
          plan: tier,
          plan_interval: plan.interval,
          plan_status: owner.plan_status === "cancelling" ? "cancelling" : "active",
          plan_current_period_end: cashfreePaidUntil(sub),
        })
        .eq("id", owner.id);
      return;
    case "ON_HOLD":
    case "PAUSED":
    case "CUSTOMER_PAUSED":
      // A renewal failed, or the mandate was paused in the UPI app; access
      // continues through the grace period.
      await admin.from("profiles").update({ plan_status: "past_due" }).eq("id", owner.id);
      return;
    case "CANCELLED":
    case "CUSTOMER_CANCELLED":
    case "COMPLETED":
    case "EXPIRED":
    case "CARD_EXPIRED": {
      // No more charges. Keep what's paid for, then downgrade (the reconcile
      // job comes back once the period is over).
      const until = owner.plan_current_period_end ? new Date(owner.plan_current_period_end).getTime() : 0;
      if (until > Date.now()) {
        if (owner.plan_status !== "cancelling") await admin.from("profiles").update({ plan_status: "cancelling" }).eq("id", owner.id);
        return;
      }
      const status = sub.subscription_status.endsWith("CANCELLED") ? "cancelled" : "expired";
      await admin.rpc("downgrade_to_free", { p_creator_id: owner.id, p_status: status });
      return;
    }
    default:
      return; // INITIALIZED or LINK_EXPIRED: never authorised
  }
}

// Moves a creator's subscription to Pro. True once Cashfree has it on the Pro plan.
async function moveToPro(subscriptionId: string, interval: Interval): Promise<boolean> {
  const proPlan = cashfreePlanId("pro", interval);
  try {
    const sub = await manageSubscription(subscriptionId, "CHANGE_PLAN", proPlan);
    return sub.plan_details?.plan_id ? sub.plan_details.plan_id === proPlan : true;
  } catch (e) {
    // Already moved by an earlier attempt?
    const sub = await getSubscription(subscriptionId).catch(() => null);
    if (sub?.plan_details?.plan_id === proPlan) return true;
    console.error(`[billing] change ${subscriptionId} to Pro:`, (e as Error).message);
    return false;
  }
}

// Creator → Pro while nothing has been charged yet (subscribed during the
// trial): free, the Pro price applies from the first charge.
export async function upgradeUnpaidCashfree(subscriptionId: string, interval: Interval): Promise<boolean> {
  if (!(await moveToPro(subscriptionId, interval))) return false;
  await syncCashfreeSubscription(await getSubscription(subscriptionId));
  return true;
}

// An upgrade's one-time order: once paid, switch to Pro, record the payment
// and move the subscription to the Pro plan. Idempotent; the reconcile job
// retries a move that failed.
export async function completeCashfreeUpgrade(orderId: string) {
  const owner = await ownerBy("pending_subscription_id", orderId);
  if (!owner?.subscription_id) return;
  const admin = createAdminClient();
  const order = await getOrder(orderId);
  if (order.order_status === "EXPIRED" || order.order_status === "TERMINATED") {
    await admin.from("profiles").update({ pending_subscription_id: null }).eq("id", owner.id).eq("pending_subscription_id", orderId);
    return;
  }
  if (order.order_status !== "PAID") return;

  const interval: Interval = order.order_tags?.interval === "year" ? "year" : "month";
  await admin.from("profiles").update({ plan: "pro", plan_status: "active" }).eq("id", owner.id).eq("pending_subscription_id", orderId);

  const paid = (await orderPayments(orderId)).find((p) => p.payment_status === "SUCCESS");
  if (paid) {
    const { error } = await admin.from("subscription_payments").upsert(
      {
        creator_id: owner.id,
        subscription_id: owner.subscription_id,
        payment_id: `cf_${paid.cf_payment_id}`,
        amount_paise: paise(paid.payment_amount),
        currency: "INR",
        status: "captured",
        period_end: owner.plan_current_period_end,
        description: `Reviewlabs upgrade to Pro, prorated${owner.plan_current_period_end ? ` until ${dateFmt.format(new Date(owner.plan_current_period_end))}` : ""}`,
        raw: paid,
        test: isTest(),
        ...(paid.payment_time ? { created_at: new Date(paid.payment_time).toISOString() } : {}),
      },
      { onConflict: "payment_id", ignoreDuplicates: true },
    );
    if (error) throw new Error(`record upgrade payment ${orderId}: ${error.message}`);
    emailInvoicesSoon();
  }

  if (await moveToPro(owner.subscription_id, interval)) {
    await admin.from("profiles").update({ pending_subscription_id: null }).eq("id", owner.id).eq("pending_subscription_id", orderId);
  }
}

// For the reconcile job: an upgrade order, or a subscription's real state
// plus any charge whose webhook never arrived (recording is idempotent).
export async function reconcileCashfree(id: string) {
  if (id.startsWith(CASHFREE_UPGRADE_PREFIX)) return completeCashfreeUpgrade(id);
  const sub = await getSubscription(id);
  const owner = await ownerBy("subscription_id", id);
  if (owner) for (const payment of await subscriptionPayments(id)) await recordCashfreePlanPayment(sub, payment, owner.id);
  await syncCashfreeSubscription(sub);
}

// Has the subscription been charged yet? (Not while still in the trial.)
export async function hasCashfreeCharge(subscriptionId: string): Promise<boolean> {
  return (await subscriptionPayments(subscriptionId)).some((p) => p.payment_type === "CHARGE" && p.payment_status === "SUCCESS");
}
