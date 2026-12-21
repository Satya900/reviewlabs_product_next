"use server";

import { revalidatePath } from "next/cache";
import { requireCreator } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { billingReturnUrl } from "@/lib/billing";
import { cancelSubscription as cancelPayPalSubscription, createSubscription, getSubscription } from "@/lib/paypal";
import * as cashfree from "@/lib/cashfree";
import { cashfreePaidUntil, hasCashfreeCharge, upgradeUnpaidCashfree } from "@/lib/billing-cashfree";
import {
  CASHFREE_SUBSCRIPTION_PREFIX,
  CASHFREE_UPGRADE_PREFIX,
  canUpgradeInOneClick,
  cashfreePlanId,
  currentTier,
  inUnpaidTrial,
  planName,
  planProvider,
  subscriptionProvider,
  upgradeQuote,
  type Interval,
  type Tier,
} from "@/lib/plans";
import { isValidGstin, stateName } from "@/lib/gst";
import { isCountryCode } from "@/lib/countries";

// What Cashfree's checkout needs to open (creators in India): a subscription
// mandate, or a one-time order for an upgrade's prorated part.
export type CashfreeCheckout = { kind: "subscription" | "order"; sessionId: string; mode: "sandbox" | "production" };
export type StartResult = { error?: string; ok?: string; approveUrl?: string; cashfree?: CashfreeCheckout };

const checkout = (kind: CashfreeCheckout["kind"], sessionId: string | undefined): CashfreeCheckout => {
  if (!sessionId) throw new Error(`Cashfree returned no session for the ${kind}`);
  return { kind, sessionId, mode: env.cashfreeEnv() };
};
// Our ids at Cashfree: a prefix, the creator and the time.
const cashfreeId = (prefix: string, creatorId: string) => `${prefix}${creatorId.replace(/-/g, "").slice(0, 12)}_${Date.now().toString(36)}`;
const cashfreeReturnUrl = (param: "subscription_id" | "order_id", id: string) => `${env.appUrl()}/api/billing/cashfree?${param}=${encodeURIComponent(id)}`;

const cancelUrl = () => `${env.appUrl()}/dashboard/billing?paypal=cancelled`;

// Creates a subscription for Creator or Pro. Outside India: PayPal, approved on
// PayPal's site, back to /api/billing/return. In India: Cashfree, authorised
// with UPI AutoPay or a card in Cashfree's checkout, back to
// /api/billing/cashfree. During the trial, billing starts when the trial
// ends, so no trial days are lost.
export async function startSubscription(tier: Tier, interval: Interval): Promise<StartResult> {
  const profile = await requireCreator();
  if (profile.is_admin) return { error: "Admin accounts already have every feature." };
  if ((tier !== "creator" && tier !== "pro") || (interval !== "month" && interval !== "year")) return { error: "Choose a plan and billing period." };
  if (!profile.residence_country) return { error: "Tell us which country you live in first (at the top of this page)." };
  const now = currentTier(profile);
  // Includes "cancelling": a second subscription would charge twice for the overlap.
  if (now === "creator" || now === "pro") {
    return { error: `You're on ${planName(now)} until the end of this billing period. To switch plans, write to us and we'll move you over.` };
  }

  // Start billing at the end of the trial if more than an hour of it is left.
  const trialEnd = profile.trial_ends_at ? new Date(profile.trial_ends_at) : null;
  const startsAfterTrial = now === "trial" && !!trialEnd && trialEnd.getTime() - Date.now() > 3600_000;

  if (planProvider(profile) === "cashfree") {
    if (!env.cashfreeEnabled()) return { error: "Payments in rupees aren't open yet. We'll email you as soon as they are." };
    if (!profile.phone) return { error: "UPI AutoPay needs your mobile number. Write to us and we'll add it to your account." };
    // Cashfree charges from the first charge date: the end of the trial, or
    // tomorrow (the earliest it can debit). The plan is on from now.
    const firstChargeAt = startsAfterTrial ? trialEnd! : new Date(Date.now() + 86_400_000);
    const id = cashfreeId(CASHFREE_SUBSCRIPTION_PREFIX, profile.id);
    try {
      const sub = await cashfree.createSubscription({
        subscriptionId: id,
        planId: cashfreePlanId(tier, interval),
        customer: { name: profile.name, email: profile.email, phone: profile.phone },
        firstChargeAt,
        returnUrl: cashfreeReturnUrl("subscription_id", id),
        tags: { creator_id: profile.id, tier, interval },
      });
      await createAdminClient()
        .from("profiles")
        .update({ subscription_id: id, plan_status: "created", plan_interval: interval })
        .eq("id", profile.id);
      return { cashfree: checkout("subscription", sub.subscription_session_id) };
    } catch (e) {
      console.error("[billing] create cashfree subscription", (e as Error).message);
      return { error: "We couldn't start the subscription right now. Please try again." };
    }
  }

  try {
    const { subscription, approveUrl } = await createSubscription({
      planId: env.paypalPlanId(tier, interval),
      creatorId: profile.id,
      startTime: startsAfterTrial ? trialEnd! : undefined,
      returnUrl: billingReturnUrl(),
      cancelUrl: cancelUrl(),
      email: profile.email,
      name: profile.name,
    });
    await createAdminClient()
      .from("profiles")
      .update({ subscription_id: subscription.id, plan_status: "created", plan_interval: interval })
      .eq("id", profile.id);
    return { approveUrl };
  } catch (e) {
    console.error("[billing] create subscription", (e as Error).message);
    return { error: "We couldn't start the subscription right now. Please try again." };
  }
}

// Stops renewals; they keep their plan until the end of the paid period.
export async function cancelSubscription(): Promise<{ error?: string; ok?: string }> {
  const profile = await requireCreator();
  if (!profile.subscription_id || (profile.plan !== "creator" && profile.plan !== "pro")) return { error: "There's no active subscription to cancel." };
  try {
    if (subscriptionProvider(profile.subscription_id) === "cashfree") {
      // Stops future charges now; access runs to the end of what's paid for.
      await cashfree.manageSubscription(profile.subscription_id, "CANCEL");
    } else {
      await cancelPayPalSubscription(profile.subscription_id, "Cancelled by the creator");
    }
  } catch (e) {
    console.error("[billing] cancel", (e as Error).message);
    return { error: "Couldn't cancel right now. Please try again." };
  }
  await createAdminClient().from("profiles").update({ plan_status: "cancelling" }).eq("id", profile.id);
  revalidatePath("/dashboard/billing");
  return { ok: `Cancelled. You keep ${planName(profile.plan as Tier)} until the end of this billing period.` };
}

// Name, country, address and (in India) state and GSTIN printed on the
// creator's invoices. Applies to invoices issued from now on.
export async function saveBillingDetails(_prev: { error?: string; ok?: string } | null, formData: FormData): Promise<{ error?: string; ok?: string }> {
  const profile = await requireCreator();
  const text = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max);
  const name = text("billing_name", 200);
  // Invoices follow the country of residence, which also decides how they pay.
  const country = profile.residence_country ?? text("billing_country", 2).toUpperCase();
  const address = text("billing_address", 500);
  let gstin = text("billing_gstin", 15).toUpperCase();
  let stateCode = text("billing_state_code", 2);
  if (!name) return { error: "Enter the name for your invoices." };
  if (!isCountryCode(country)) return { error: "Choose your country." };
  if (country === "IN") {
    if (gstin) {
      if (!isValidGstin(gstin)) return { error: "That GSTIN doesn't look right. Check it on your GST certificate." };
      stateCode = gstin.slice(0, 2); // a GSTIN's state is its first two digits
    }
    if (!stateName(stateCode)) return { error: "Choose your state." };
  } else {
    gstin = "";
    stateCode = "";
  }
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ billing_name: name, billing_country: country, billing_gstin: gstin || null, billing_state_code: stateCode || null, billing_address: address || null })
    .eq("id", profile.id);
  if (error) return { error: "Couldn't save right now. Please try again." };
  revalidatePath("/dashboard/billing");
  return { ok: "Saved." };
}

export type UpgradeResult = StartResult;

// Creator → Pro now, with the prorated difference charged upfront. PayPal: a
// new Pro subscription starting when the Creator period ends, with a setup
// fee; the Creator subscription stops renewing once the creator approves it.
// Cashfree: a one-time order, then the same subscription moves to the Pro plan.
export async function startUpgrade(): Promise<UpgradeResult> {
  const profile = await requireCreator();
  if (!canUpgradeInOneClick(profile)) return { error: "Upgrading in one click needs an active monthly or yearly Creator plan. Write to us and we'll move you to Pro." };
  const interval = profile.plan_interval as Interval;
  if (subscriptionProvider(profile.subscription_id!) === "cashfree") return startCashfreeUpgrade(profile, interval);
  try {
    const current = await getSubscription(profile.subscription_id!);
    const renews = current.billing_info?.next_billing_time ? new Date(current.billing_info.next_billing_time) : null;
    if (current.status !== "ACTIVE" || !renews) return { error: "Your Creator plan isn't active right now. Please try again later or write to us." };
    // A renewal minutes away is about to charge anyway.
    if (renews.getTime() - Date.now() < 30 * 60_000) return { error: "Your Creator plan renews in the next few minutes. Please try again in an hour." };
    // Nothing charged on the Creator plan yet (subscribed during the trial):
    // switch to Pro for free; Pro's first charge is on the same date.
    const quote = upgradeQuote(interval, renews, Date.now(), !current.billing_info?.last_payment && inUnpaidTrial(profile));

    // A previous upgrade the creator didn't finish: drop it first.
    if (profile.pending_subscription_id) await cancelPayPalSubscription(profile.pending_subscription_id, "Upgrade not completed").catch(() => null);
    const { subscription, approveUrl } = await createSubscription({
      planId: env.paypalPlanId("pro", interval),
      creatorId: profile.id,
      startTime: renews,
      setupFee: quote.paise ? { minor: quote.paise, currency: "USD" } : undefined,
      returnUrl: billingReturnUrl(),
      cancelUrl: cancelUrl(),
      email: profile.email,
      name: profile.name,
    });
    await createAdminClient().from("profiles").update({ pending_subscription_id: subscription.id }).eq("id", profile.id);
    return { approveUrl };
  } catch (e) {
    console.error("[billing] start upgrade", (e as Error).message);
    return { error: "We couldn't start the upgrade right now. Please try again." };
  }
}

async function startCashfreeUpgrade(profile: Awaited<ReturnType<typeof requireCreator>>, interval: Interval): Promise<UpgradeResult> {
  // A yearly Creator mandate only covers the Creator price.
  if (interval === "year") return { error: "To move a yearly plan to Pro, write to us and we'll switch you over." };
  try {
    const current = await cashfree.getSubscription(profile.subscription_id!);
    const until = cashfreePaidUntil(current);
    if (current.subscription_status !== "ACTIVE" || !until) return { error: "Your Creator plan isn't active right now. Please try again later or write to us." };
    const renews = new Date(until);
    // Cashfree tells the bank about a charge a day ahead; don't change it under them.
    if (renews.getTime() - Date.now() < 26 * 3600_000) return { error: "Your Creator plan renews within a day. Please upgrade after the renewal." };

    // Nothing charged yet (subscribed during the trial): free, Pro from the first charge.
    if (!(await hasCashfreeCharge(current.subscription_id)) && inUnpaidTrial(profile)) {
      if (!(await upgradeUnpaidCashfree(current.subscription_id, interval))) return { error: "We couldn't upgrade you right now. Please try again." };
      revalidatePath("/dashboard/billing");
      return { ok: "You're on Pro now." };
    }

    const quote = upgradeQuote(interval, renews, Date.now(), false, "INR");
    const orderId = cashfreeId(CASHFREE_UPGRADE_PREFIX, profile.id);
    const order = await cashfree.createOrder({
      orderId,
      paise: quote.paise,
      customer: { id: profile.id, name: profile.name, email: profile.email, phone: profile.phone ?? "" },
      returnUrl: cashfreeReturnUrl("order_id", orderId),
      note: "Upgrade to Pro (prorated)",
      tags: { creator_id: profile.id, interval, subscription_id: current.subscription_id },
    });
    await createAdminClient().from("profiles").update({ pending_subscription_id: orderId }).eq("id", profile.id);
    return { cashfree: checkout("order", order.payment_session_id) };
  } catch (e) {
    console.error("[billing] start cashfree upgrade", (e as Error).message);
    return { error: "We couldn't start the upgrade right now. Please try again." };
  }
}

// Accounts from before signup asked for it: set the country of residence once.
// After that only an admin can change it (it decides how they pay).
export async function setResidenceCountry(_prev: { error?: string; ok?: string } | null, formData: FormData): Promise<{ error?: string; ok?: string }> {
  const profile = await requireCreator();
  if (profile.residence_country) return { error: "Your country is already set. Write to us if it's wrong." };
  const country = String(formData.get("country") ?? "").trim().toUpperCase();
  if (!isCountryCode(country)) return { error: "Choose your country." };
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ residence_country: country, billing_country: country })
    .eq("id", profile.id)
    .is("residence_country", null);
  if (error) return { error: "Couldn't save right now. Please try again." };
  revalidatePath("/dashboard/billing");
  return { ok: "Saved." };
}
