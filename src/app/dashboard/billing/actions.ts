"use server";

import { revalidatePath } from "next/cache";
import { requireCreator } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { billingReturnUrl } from "@/lib/billing";
import { cancelSubscription as cancelPayPalSubscription, createSubscription, getSubscription } from "@/lib/paypal";
import { canUpgradeInOneClick, currentTier, inUnpaidTrial, planName, upgradeQuote, type Interval, type Tier } from "@/lib/plans";
import { isValidGstin, stateName } from "@/lib/gst";
import { isCountryCode } from "@/lib/countries";

export type StartResult = { error?: string; approveUrl?: string };

const cancelUrl = () => `${env.appUrl()}/dashboard/billing?paypal=cancelled`;

// Creates a PayPal subscription for Creator or Pro; the creator approves it on
// PayPal's site and comes back to /api/billing/return. During the trial,
// billing starts when the trial ends, so no trial days are lost.
export async function startSubscription(tier: Tier, interval: Interval): Promise<StartResult> {
  const profile = await requireCreator();
  if (profile.is_admin) return { error: "Admin accounts already have every feature." };
  if ((tier !== "creator" && tier !== "pro") || (interval !== "month" && interval !== "year")) return { error: "Choose a plan and billing period." };
  const now = currentTier(profile);
  // Includes "cancelling": a second subscription would charge twice for the overlap.
  if (now === "creator" || now === "pro") {
    return { error: `You're on ${planName(now)} until the end of this billing period. To switch plans, write to us and we'll move you over.` };
  }

  // Start billing at the end of the trial if more than an hour of it is left.
  const trialEnd = profile.trial_ends_at ? new Date(profile.trial_ends_at) : null;
  const startsAfterTrial = now === "trial" && !!trialEnd && trialEnd.getTime() - Date.now() > 3600_000;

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
    await cancelPayPalSubscription(profile.subscription_id, "Cancelled by the creator");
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
  const country = text("billing_country", 2).toUpperCase();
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

export type UpgradeResult = { error?: string; approveUrl?: string };

// Creator → Pro now. A new Pro subscription starts when the Creator period
// ends, with the prorated difference charged upfront as its setup fee. The
// Creator subscription stops renewing once the creator approves it.
export async function startUpgrade(): Promise<UpgradeResult> {
  const profile = await requireCreator();
  if (!canUpgradeInOneClick(profile)) return { error: "Upgrading in one click needs an active monthly or yearly Creator plan. Write to us and we'll move you to Pro." };
  const interval = profile.plan_interval as Interval;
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
