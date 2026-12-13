import { NextResponse, type NextRequest } from "next/server";
import { getProfile } from "@/lib/auth";
import { env } from "@/lib/env";
import { connectUrl } from "@/lib/paypal";
import { STATE_COOKIE, newLoginState, redirectUri } from "@/lib/paypal-connect";

// "Connect PayPal": off to PayPal's login. PayPal sends the creator back to
// /api/paypal/callback with a one-time code.
export async function GET(request: NextRequest) {
  const returnTo = request.nextUrl.searchParams.get("from") === "setup" ? "setup" : "settings";
  const profile = await getProfile();
  if (!profile) return NextResponse.redirect(new URL("/login?next=/dashboard/settings", request.url));
  if (!env.paypalEnabled()) return NextResponse.redirect(new URL("/dashboard/settings?paypal=unavailable", request.url));

  const { state, nonce } = newLoginState(profile.id, returnTo);
  const response = NextResponse.redirect(connectUrl(state, redirectUri()));
  response.cookies.set(STATE_COOKIE, nonce, { httpOnly: true, secure: env.appUrl().startsWith("https"), sameSite: "lax", path: "/api/paypal", maxAge: 900 });
  return response;
}
