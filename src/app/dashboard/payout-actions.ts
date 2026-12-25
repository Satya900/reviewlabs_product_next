"use server";

import { revalidatePath } from "next/cache";
import { requireCreator } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  cleanHolderName,
  isValidIfsc,
  normalizeAccountNumber,
  normalizeIfsc,
  normalizePan,
  normalizeUpi,
  payoutDetailsError,
} from "@/lib/bank-details";

// Razorpay's free public IFSC directory: the bank's name for a code, null when
// the code doesn't exist. Throws when the directory can't be reached, so the
// creator isn't blocked by it.
async function bankForIfsc(ifsc: string): Promise<string | null> {
  const res = await fetch(`https://ifsc.razorpay.com/${ifsc}`, { signal: AbortSignal.timeout(5000), cache: "force-cache" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`IFSC lookup ${res.status}`);
  const data = (await res.json()) as { BANK?: string; BRANCH?: string };
  return [data.BANK, data.BRANCH].filter(Boolean).join(", ").slice(0, 100) || null;
}

// Where the creator's weekly payouts go, and their PAN.
export async function savePayoutDetails(_prev: { error?: string; ok?: string } | null, formData: FormData): Promise<{ error?: string; ok?: string }> {
  const profile = await requireCreator();
  const text = (k: string) => String(formData.get(k) ?? "");
  const input = {
    pan: text("pan"),
    accountName: text("account_name"),
    accountNumber: text("account_number"),
    confirmAccountNumber: text("confirm_account_number"),
    ifsc: text("ifsc"),
    upi: text("upi"),
  };
  const problem = payoutDetailsError(input);
  if (problem) return { error: problem };

  const hasBank = Boolean(input.accountNumber.trim());
  const ifsc = hasBank ? normalizeIfsc(input.ifsc) : null;
  let bankName: string | null = null;
  if (ifsc && isValidIfsc(ifsc)) {
    try {
      bankName = await bankForIfsc(ifsc);
      if (!bankName) return { error: "We couldn't find that IFSC. Check it on your passbook or cheque." };
    } catch {
      bankName = null; // directory unreachable: accept the well-formed code
    }
  }

  const { error } = await createAdminClient()
    .from("profiles")
    .update({
      pan: normalizePan(input.pan),
      payout_account_name: hasBank ? cleanHolderName(input.accountName) : null,
      payout_account_number: hasBank ? normalizeAccountNumber(input.accountNumber) : null,
      payout_ifsc: ifsc,
      payout_bank_name: bankName,
      payout_upi: input.upi.trim() ? normalizeUpi(input.upi) : null,
    })
    .eq("id", profile.id);
  if (error) return { error: "Couldn't save right now. Please try again." };
  revalidatePath("/dashboard/settings");
  revalidatePath("/dashboard/earnings");
  return { ok: bankName ? `Saved. Payouts go to ${bankName}.` : "Saved." };
}
