import { NextResponse, type NextRequest } from "next/server";
import { getProfile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { accountFromCode } from "@/lib/paypal";
import { STATE_COOKIE, checkLoginState, returnPaths, type ReturnTo } from "@/lib/paypal-connect";

// PayPal sends the creator back here after login with a one-time code. We keep
// the account's PayPal ID: buyers' payments name it as the payee.
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const login = checkLoginState(params.get("state") ?? "", request.cookies.get(STATE_COOKIE)?.value);
  const done = (status: string, returnTo: ReturnTo = login?.returnTo ?? "settings") => {
    const res = NextResponse.redirect(new URL(`${returnPaths[returnTo]}?paypal=${status}`, request.url));
    res.cookies.delete({ name: STATE_COOKIE, path: "/api/paypal" });
    return res;
  };
  if (params.get("error")) return done("cancelled");

  const profile = await getProfile();
  if (!profile) return NextResponse.redirect(new URL("/login?next=/dashboard/settings", request.url));
  const code = params.get("code");
  if (!code || login?.userId !== profile.id) return done("expired");

  let account;
  try {
    account = await accountFromCode(code);
  } catch (e) {
    console.error("[paypal/callback]", (e as Error).message);
    return done("failed");
  }
  // Unverified PayPal accounts can have payments held or refused.
  if (!account.verified) return done("unverified");

  const { error } = await createAdminClient()
    .from("profiles")
    .update({ paypal_merchant_id: account.merchantId, paypal_email: account.email, paypal_connected_at: new Date().toISOString() })
    .eq("id", profile.id);
  if (error) {
    // The unique index: this PayPal account belongs to another Reviewlabs store.
    if (error.code === "23505") return done("taken");
    console.error("[paypal/callback] save", error.message);
    return done("failed");
  }
  return done("connected");
}
