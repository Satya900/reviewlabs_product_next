import "server-only";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/supabase/admin";
import { escapeHtml, sendEmail } from "@/lib/email";
import { formatPaise } from "@/lib/money";
import { PAYOUT_HOLD_DAYS, PAYOUT_MIN_PAISE, maskAccountNumber } from "@/lib/bank-details";

// Weekly creator payouts, by hand. Every Monday an admin opens the due list
// (creators whose sales older than PAYOUT_HOLD_DAYS, minus refunds and fees,
// come to at least PAYOUT_MIN_PAISE), sends each one from the bank (one by one
// or with the bulk-transfer CSV) and records it with the UTR. Recording debits
// the ledger and emails the creator.

export type PayoutProfile = {
  id: string;
  email: string;
  name: string | null;
  pan?: string | null;
  payout_upi: string | null;
  payout_account_name: string | null;
  payout_account_number: string | null;
  payout_ifsc: string | null;
};

type Destination = { method: "upi" | "bank_transfer"; mode: "UPI" | "IMPS"; label: string };

export type PayResult = { ok: true; payoutId: string; amountPaise: number; status: string } | { ok: false; reason: string };

function maskUpi(vpa: string) {
  const [user, handle] = vpa.split("@");
  return `UPI ${user.slice(0, 2)}***@${handle}`;
}

// UPI if the creator added one, otherwise their bank account.
export function destinationFor(p: PayoutProfile): Destination | null {
  if (p.payout_upi) return { method: "upi", mode: "UPI", label: maskUpi(p.payout_upi) };
  if (p.payout_account_number && p.payout_ifsc && p.payout_account_name) {
    return { method: "bank_transfer", mode: "IMPS", label: `A/c ${maskAccountNumber(p.payout_account_number)} (${p.payout_ifsc})` };
  }
  return null;
}

// Emails the creator once per final status (a sent payout can later be reversed).
async function notifyCreator(payoutId: string) {
  const db = createAdminClient();
  const { data: current } = await db.from("payouts").select("status, notified_status").eq("id", payoutId).maybeSingle();
  if (!current || !["processed", "failed", "reversed", "cancelled"].includes(current.status) || current.notified_status === current.status) return;
  // Claim it atomically so two webhooks can't both send the email.
  let claim = db
    .from("payouts")
    .update({ notified_at: new Date().toISOString(), notified_status: current.status })
    .eq("id", payoutId)
    .eq("status", current.status);
  claim = current.notified_status === null ? claim.is("notified_status", null) : claim.eq("notified_status", current.notified_status);
  const { data: po } = await claim.select("amount_paise, status, utr, destination_label, failure_reason, creator_id").maybeSingle();
  if (!po) return;
  const { data: creator } = await db.from("profiles").select("email, name").eq("id", po.creator_id).maybeSingle();
  if (!creator?.email) return;
  const amount = formatPaise(po.amount_paise);
  const sent = po.status === "processed";
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const lines = sent
    ? [`We sent ${amount} to your ${po.destination_label}.`, po.utr ? `Bank reference (UTR): ${po.utr}` : "", "It usually shows in your account within minutes."]
    : [
        `Your payout of ${amount} to ${po.destination_label} didn't go through${po.failure_reason ? `: ${po.failure_reason}` : "."}`,
        "The money is back in your Reviewlabs balance. Check your payout details in Settings; we'll send it again with the next weekly payout.",
      ];
  const settingsUrl = `${env.appUrl()}/dashboard/settings`;
  try {
    await sendEmail({
      to: creator.email,
      subject: sent ? `${amount} is on its way to you` : `Your ${amount} payout needs attention`,
      html: `<div style="background:#f7f7f7;padding:32px 12px;"><div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dee1e6;border-radius:24px;padding:32px;font-family:${font};color:#0a0b0d;">
  <p style="margin:0;font-size:14px;color:#7c828a;">Reviewlabs payouts</p>
  <h1 style="margin:8px 0 0 0;font-size:28px;line-height:1.15;font-weight:400;letter-spacing:-0.6px;">${sent ? `${amount} sent` : "Payout didn't go through"}</h1>
  ${lines.filter(Boolean).map((l) => `<p style="margin:10px 0 0 0;font-size:16px;line-height:1.5;color:#5b616e;">${escapeHtml(l)}</p>`).join("")}
  ${sent ? "" : `<p style="margin:20px 0 0 0;"><a href="${settingsUrl}" style="display:inline-block;background:#0052ff;color:#ffffff;font-size:14px;font-weight:600;text-decoration:none;padding:10px 18px;border-radius:100px;">Check payout details</a></p>`}
</div></div>`,
      text: [...lines.filter(Boolean), sent ? "" : settingsUrl].filter(Boolean).join("\n\n"),
    });
  } catch (e) {
    console.error(`[payouts] notify ${payoutId}:`, (e as Error).message);
  }
}

// Records a payout the admin already sent by hand, then emails the creator.
export async function recordManualPayout(creatorId: string, amountPaise: number, utr: string, adminId: string): Promise<PayResult> {
  const db = createAdminClient();
  const [{ data: balance }, { data: profile }] = await Promise.all([
    db.from("creator_balances").select("available_paise").eq("creator_id", creatorId).maybeSingle(),
    db.from("profiles").select("id, email, name, payout_upi, payout_account_name, payout_account_number, payout_ifsc").eq("id", creatorId).maybeSingle(),
  ]);
  if (!profile) return { ok: false, reason: "Creator not found." };
  const available = Number(balance?.available_paise ?? 0);
  if (amountPaise > available) return { ok: false, reason: `Only ${formatPaise(available)} is available to pay (sales from the last ${PAYOUT_HOLD_DAYS} days are on hold).` };
  const dest = destinationFor(profile);
  const { data: payoutId, error } = await db.rpc("record_payout", {
    p_creator_id: creatorId,
    p_amount_paise: amountPaise,
    p_method: dest?.method ?? "other",
    p_reference: utr,
    p_note: null,
    p_created_by: adminId,
  });
  if (error) throw new Error(`record_payout failed: ${error.message}`);
  await db.from("payouts").update({ utr, destination_label: dest?.label ?? null, mode: dest?.mode ?? null, processed_at: new Date().toISOString() }).eq("id", payoutId);
  await notifyCreator(payoutId as string);
  return { ok: true, payoutId: payoutId as string, amountPaise, status: "processed" };
}

export type DuePayout = PayoutProfile & { available_paise: number; destination: string | null };

// Creators to pay this week: payable balance of at least ₹500, payout details
// and PAN saved, email verified, payouts not paused, nothing already on its way.
export async function duePayouts(): Promise<DuePayout[]> {
  const db = createAdminClient();
  const { data: balances } = await db.from("creator_balances").select("creator_id, available_paise").gte("available_paise", PAYOUT_MIN_PAISE);
  const ids = (balances ?? []).map((b) => b.creator_id as string);
  if (!ids.length) return [];
  const [{ data: profiles }, { data: open }] = await Promise.all([
    db
      .from("profiles")
      .select("id, email, name, pan, is_admin, email_verified_at, payouts_paused, payout_upi, payout_account_name, payout_account_number, payout_ifsc")
      .in("id", ids),
    db.from("payouts").select("creator_id").in("creator_id", ids).in("status", ["queued", "processing"]),
  ]);
  const busy = new Set((open ?? []).map((p) => p.creator_id as string));
  const available = new Map((balances ?? []).map((b) => [b.creator_id as string, Number(b.available_paise)]));
  return (profiles ?? [])
    .filter((p) => !p.payouts_paused && p.pan && (p.email_verified_at || p.is_admin) && !busy.has(p.id))
    .map((p) => ({ ...(p as PayoutProfile), available_paise: available.get(p.id) ?? 0, destination: destinationFor(p as PayoutProfile)?.label ?? null }))
    .filter((p) => p.destination);
}
