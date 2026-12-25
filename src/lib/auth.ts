import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import { currentTier } from "@/lib/plans";

export type Profile = {
  id: string;
  email: string;
  name: string | null;
  is_admin: boolean;
  plan: "free" | "creator" | "pro";
  plan_status: "none" | "created" | "active" | "past_due" | "cancelling" | "cancelled" | "halted" | "expired";
  plan_current_period_end: string | null;
  subscription_id: string | null;
  pending_subscription_id: string | null;
  commission_bps: number | null;
  plan_interval: "month" | "year" | null;
  intro_used: boolean;
  trial_ends_at: string | null;
  billing_name: string | null;
  billing_gstin: string | null;
  billing_state_code: string | null;
  billing_address: string | null;
  billing_country: string | null;
  handle: string | null;
  avatar_url: string | null;
  bio: string;
  social_links: Record<string, string>;
  featured_page_id: string | null;
  email_verified_at: string | null;
  verification_sent_at: string | null;
  store_currency: "INR" | "USD";
  paypal_merchant_id: string | null;
  paypal_email: string | null;
  paypal_connected_at: string | null;
  // Set at signup; decides the tax on plan invoices (GST in India, export elsewhere).
  residence_country: string | null;
  phone: string | null;
  // Weekly payouts (written by the server only).
  pan: string | null;
  payout_upi: string | null;
  payout_account_name: string | null;
  payout_account_number: string | null;
  payout_ifsc: string | null;
  payout_bank_name: string | null;
  payouts_paused: boolean;
};

// Session JWT is verified (locally with asymmetric signing keys, otherwise by
// the Auth server), then the profile is loaded. Deduplicated per request.
export const getProfile = cache(async (): Promise<Profile | null> => {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims?.sub;
  if (!userId) return null;
  const { data } = await supabase.from("profiles").select("*").eq("id", userId).single();
  return (data as Profile | null) ?? null;
});

export async function requireCreator(): Promise<Profile> {
  const profile = await getProfile();
  if (!profile) redirect("/login");
  return profile;
}

// Everything in the dashboard except Plan and billing needs a paid plan
// (or a trial granted before the paywall).
export async function requirePlan(): Promise<Profile> {
  const profile = await requireCreator();
  if (currentTier(profile) === "none") redirect("/dashboard/billing");
  return profile;
}

// Call it in every admin page and action, not only in the admin layout: a
// layout doesn't re-run on client navigation and doesn't stop its pages from
// rendering.
export async function requireAdmin(): Promise<Profile> {
  const profile = await requireCreator();
  if (!profile.is_admin) redirect("/dashboard");
  return profile;
}
