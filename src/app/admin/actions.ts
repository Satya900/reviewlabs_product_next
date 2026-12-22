"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendVerificationEmail } from "@/lib/email-verification";
import { isValidGstin } from "@/lib/gst";
import { escapeHtml, sendEmail } from "@/lib/email";
import { env } from "@/lib/env";
import { isCountryCode } from "@/lib/countries";
import { formatMoney, rupeesToPaise } from "@/lib/money";
import { refundPayment } from "@/lib/razorpay";
import { payCreator, recordManualPayout } from "@/lib/payouts";

export type ActionState = { error?: string; ok?: string } | null;

// ---------------------------------------------------------------- creator plans

const grantSchema = z.object({ creator_id: z.uuid(), days: z.coerce.number().int().min(1).max(3650), tier: z.enum(["creator", "pro"]).default("creator") });

// Gives a creator Creator or Pro without a PayPal subscription (comps,
// partners, or moving someone between plans by hand).
export async function grantCreatorPlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = grantSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Enter the number of days" };
  const until = new Date(Date.now() + parsed.data.days * 86_400_000).toISOString();
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ plan: parsed.data.tier, plan_status: "active", plan_current_period_end: until })
    .eq("id", parsed.data.creator_id);
  if (error) return { error: error.message };
  revalidatePath(`/admin/creators/${parsed.data.creator_id}`);
  revalidatePath("/admin");
  return { ok: `${parsed.data.tier === "pro" ? "Pro" : "Creator"} plan active until ${until.slice(0, 10)}` };
}


// Country of residence: decides Razorpay (India) or PayPal for their plan.
// Changing it doesn't move an existing subscription; that stays where it is.
export async function setCreatorCountry(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const creatorId = String(formData.get("creator_id") ?? "");
  const country = String(formData.get("country") ?? "").toUpperCase();
  if (!z.uuid().safeParse(creatorId).success || !isCountryCode(country)) return { error: "Choose a country" };
  const { error } = await createAdminClient().from("profiles").update({ residence_country: country, billing_country: country }).eq("id", creatorId);
  if (error) return { error: error.message };
  revalidatePath(`/admin/creators/${creatorId}`);
  return { ok: "Saved" };
}

export async function revokeCreatorPlan(creatorId: string): Promise<ActionState> {
  await requireAdmin();
  const { error } = await createAdminClient().rpc("downgrade_to_free", { p_creator_id: creatorId, p_status: "cancelled" });
  if (error) return { error: error.message };
  revalidatePath(`/admin/creators/${creatorId}`);
  revalidatePath("/admin");
  return { ok: "Plan ended. Their store is offline unless they are still in their trial." };
}

// ---------------------------------------------------------------- creator accounts

const createCreatorSchema = z.object({
  name: z.string().trim().min(1, "Enter their name").max(80),
  email: z.email("Enter a valid email").max(200).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(8, "Use at least 8 characters").max(72, "Use at most 72 characters"),
  verification: z.enum(["send", "verified", "later"]),
});

export type CreateCreatorState = { error?: string; ok?: string; creatorId?: string; email?: string } | null;

// An admin sets up an account and shares the login details with the creator.
// They sign in straight away; their email is verified as chosen below.
export async function createCreatorAccount(_prev: CreateCreatorState, formData: FormData): Promise<CreateCreatorState> {
  const admin = await requireAdmin();
  const parsed = createCreatorSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { name, email, password, verification } = parsed.data;

  const db = createAdminClient();
  const { data, error } = await db.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
  if (error || !data.user) {
    if (error?.code === "email_exists" || /already been registered|already exists/i.test(error?.message ?? "")) {
      return { error: "An account with this email already exists." };
    }
    return { error: error?.message ?? "Couldn't create the account" };
  }
  const id = data.user.id;
  if (verification === "verified") {
    await db.from("profiles").update({ email_verified_at: new Date().toISOString() }).eq("id", id);
  } else if (verification === "send") {
    try {
      await sendVerificationEmail({ id, email, name });
    } catch (e) {
      console.error("[admin] verification email", (e as Error).message);
      return { ok: "Account created, but the verification email didn't send. They can send it again from the banner in their dashboard.", creatorId: id, email };
    }
  }
  console.info(`[admin] ${admin.email} created creator account ${id}`);
  revalidatePath("/admin");
  return { ok: "Account created", creatorId: id, email };
}

export async function markEmailVerified(creatorId: string): Promise<ActionState> {
  await requireAdmin();
  if (!z.uuid().safeParse(creatorId).success) return { error: "Invalid creator" };
  const { error } = await createAdminClient().from("profiles").update({ email_verified_at: new Date().toISOString() }).eq("id", creatorId).is("email_verified_at", null);
  if (error) return { error: error.message };
  revalidatePath(`/admin/creators/${creatorId}`);
  revalidatePath("/admin");
  return { ok: "Email marked as verified" };
}

export async function resendCreatorVerification(creatorId: string): Promise<ActionState> {
  await requireAdmin();
  if (!z.uuid().safeParse(creatorId).success) return { error: "Invalid creator" };
  const { data: p } = await createAdminClient().from("profiles").select("id, email, name, email_verified_at").eq("id", creatorId).maybeSingle();
  if (!p) return { error: "Creator not found" };
  if (p.email_verified_at) return { ok: "Already verified" };
  try {
    await sendVerificationEmail(p);
  } catch (e) {
    return { error: (e as Error).message };
  }
  return { ok: `Verification link sent to ${p.email}` };
}

// Our own details for GST invoices. Invoices are issued only once the GSTIN is
// set; plan payments made before that are invoiced by the next reconcile run.
export async function saveGstSettings(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const text = (k: string, max: number) => String(formData.get(k) ?? "").trim().slice(0, max);
  const gstin = text("gstin", 15).toUpperCase();
  const legalName = text("legal_name", 200);
  const address = text("address", 500);
  if (!isValidGstin(gstin)) return { error: "That GSTIN doesn't look right." };
  if (!legalName) return { error: "Enter the legal name from your GST certificate." };
  if (!address) return { error: "Enter your registered address." };
  const { error } = await createAdminClient()
    .from("gst_settings")
    .update({ gstin, legal_name: legalName, trade_name: text("trade_name", 200) || null, address, sac: text("sac", 8) || "998314", updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) return { error: error.message };
  revalidatePath("/admin/invoices");
  return { ok: "Saved. New plan payments get an invoice straight away; earlier ones within 15 minutes." };
}

// AutoDM early access: after adding the creator's Facebook account as a Tester
// in the Meta App Dashboard, mark them invited (emails them the next step).
export async function decideAutodmAccess(creatorId: string, status: "invited" | "declined"): Promise<ActionState> {
  await requireAdmin();
  const db = createAdminClient();
  const { data: req } = await db.from("autodm_access_requests").update({ status, decided_at: new Date().toISOString() }).eq("creator_id", creatorId).select("ig_username").maybeSingle();
  if (!req) return { error: "Request not found." };
  if (status === "invited") {
    const { data: p } = await db.from("profiles").select("email, name").eq("id", creatorId).single();
    if (p) {
      const link = `${env.appUrl()}/dashboard/autodm`;
      const lines = [
        `Hi ${(p.name ?? "").split(" ")[0] || "there"},`,
        `You're in: AutoDM is ready for @${req.ig_username}. Two quick steps:`,
        "1. Open developers.facebook.com/requests while logged in to the Facebook account you gave us, and accept the Reviewlabs tester request.",
        `2. Go to AutoDM in your dashboard and click Connect Instagram: ${link}`,
      ];
      try {
        await sendEmail({ to: p.email, subject: "Your AutoDM access is ready", text: lines.join("\n\n"), html: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join("") });
      } catch (e) {
        console.error("[admin] autodm invite email:", (e as Error).message);
      }
    }
  }
  revalidatePath("/admin/autodm");
  return { ok: status === "invited" ? "Marked invited and emailed." : "Declined." };
}

// ---------------------------------------------------------------- refunds

const refundSchema = z.object({
  order_id: z.uuid(),
  amount: z.string().optional(),
  reason: z.string().trim().max(200).optional(),
});

// Refunds a buyer through Razorpay. The ledger line (taken off the creator's
// balance) is written once Razorpay processes it, here or by the webhook.
export async function refundOrder(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const parsed = refundSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Invalid input" };
  const db = createAdminClient();

  const { data: order } = await db
    .from("orders")
    .select("id, amount_paise, currency, status, provider, razorpay_payment_id, refunds(amount_paise, status)")
    .eq("id", parsed.data.order_id)
    .single();
  // Older PayPal orders went to the creator's own PayPal; only they can refund those.
  if (order?.provider === "paypal") return { error: "This was paid to the creator's PayPal. The creator refunds it from their PayPal account." };
  if (!order?.razorpay_payment_id || !["paid", "partially_refunded"].includes(order.status)) {
    return { error: "Only paid orders can be refunded" };
  }

  const alreadyRefunded = (order.refunds ?? [])
    .filter((r: { status: string }) => r.status !== "failed")
    .reduce((sum: number, r: { amount_paise: number }) => sum + r.amount_paise, 0);
  const refundable = order.amount_paise - alreadyRefunded;
  const amount = parsed.data.amount ? rupeesToPaise(parsed.data.amount) : refundable;
  if (!amount || amount <= 0 || amount > refundable) return { error: `You can refund up to ${formatMoney(refundable, order.currency)}` };

  try {
    const refund = await refundPayment(order.razorpay_payment_id, amount, { reason: parsed.data.reason || "Refund by admin", order_id: order.id });
    const { error } = await db.rpc("record_refund", {
      p_razorpay_refund_id: refund.id,
      p_razorpay_payment_id: order.razorpay_payment_id,
      p_amount_paise: refund.amount ?? amount,
      p_status: refund.status === "processed" ? "processed" : "pending",
      p_reason: parsed.data.reason || null,
    });
    if (error) return { error: `Refund created at Razorpay (${refund.id}) but not recorded: ${error.message}. The webhook will retry.` };
  } catch (e) {
    return { error: (e as Error).message || "Refund failed" };
  }
  revalidatePath("/admin/orders");
  return { ok: "Refund started" };
}

// ---------------------------------------------------------------- payouts

const manualPayoutSchema = z.object({
  creator_id: z.uuid(),
  amount: z.string().min(1),
  utr: z.string().trim().min(6, "Enter the bank reference (UTR)").max(40),
});

// Records a payout the admin sent by bank transfer, then emails the creator.
export async function markPayoutPaid(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const parsed = manualPayoutSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid input" };
  const amount = rupeesToPaise(parsed.data.amount);
  if (!amount || amount <= 0) return { error: "Enter the amount you sent" };
  const result = await recordManualPayout(parsed.data.creator_id, amount, parsed.data.utr, admin.id);
  if (!result.ok) return { error: result.reason };
  revalidatePath("/admin/payouts");
  return { ok: "Recorded. The creator has been emailed." };
}

// Pays the creator's payable balance now through RazorpayX.
export async function payCreatorNow(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const creatorId = String(formData.get("creator_id") ?? "");
  if (!z.uuid().safeParse(creatorId).success) return { error: "Invalid creator" };
  const result = await payCreator(creatorId, { createdBy: admin.id });
  if (!result.ok) return { error: result.reason };
  revalidatePath("/admin/payouts");
  return { ok: `${formatMoney(result.amountPaise, "INR")} ${result.status === "processed" ? "sent" : "on its way"}.` };
}

// Stops (or restarts) a creator's payouts, for example while checking their details.
export async function setPayoutsPaused(_prev: ActionState, formData: FormData): Promise<ActionState> {
  await requireAdmin();
  const creatorId = String(formData.get("creator_id") ?? "");
  if (!z.uuid().safeParse(creatorId).success) return { error: "Invalid creator" };
  const paused = formData.get("paused") === "true";
  const { error } = await createAdminClient().from("profiles").update({ payouts_paused: paused }).eq("id", creatorId);
  if (error) return { error: "Couldn't save right now." };
  revalidatePath("/admin/payouts");
  revalidatePath(`/admin/creators/${creatorId}`);
  return { ok: paused ? "Payouts paused." : "Payouts restarted." };
}
