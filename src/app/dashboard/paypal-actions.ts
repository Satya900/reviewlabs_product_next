"use server";

import { revalidatePath } from "next/cache";
import { requirePlan } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

export type PayPalActionState = { error?: string; ok?: string } | null;

// Buyers can't pay a USD store until PayPal is connected again.
export async function disconnectPayPal(): Promise<PayPalActionState> {
  const profile = await requirePlan();
  const { error } = await createAdminClient()
    .from("profiles")
    .update({ paypal_merchant_id: null, paypal_email: null, paypal_connected_at: null })
    .eq("id", profile.id);
  if (error) return { error: "Couldn't disconnect PayPal. Please try again." };
  revalidatePath("/dashboard", "layout");
  return { ok: "PayPal disconnected." };
}
