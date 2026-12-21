import { NextResponse, type NextRequest } from "next/server";
import { getProfile } from "@/lib/auth";
import { getSubscription } from "@/lib/cashfree";
import { completeCashfreeUpgrade, syncCashfreeSubscription } from "@/lib/billing-cashfree";

// Cashfree sends the creator back here after checkout: a subscription mandate
// (?subscription_id=cfsub_…) or an upgrade's order (?order_id=cfup_…). The
// webhook does the same work; this makes the plan turn on as soon as they land.
export async function GET(request: NextRequest) {
  const done = (status: string) => NextResponse.redirect(new URL(`/dashboard/billing?cashfree=${status}`, request.url));
  const profile = await getProfile();
  if (!profile) return NextResponse.redirect(new URL("/login?next=/dashboard/billing", request.url));

  const subscriptionId = request.nextUrl.searchParams.get("subscription_id");
  const orderId = request.nextUrl.searchParams.get("order_id");
  try {
    if (orderId) {
      if (orderId !== profile.pending_subscription_id) return done("unknown");
      await completeCashfreeUpgrade(orderId);
      return done("upgraded");
    }
    if (!subscriptionId || subscriptionId !== profile.subscription_id) return done("unknown");
    const sub = await getSubscription(subscriptionId);
    await syncCashfreeSubscription(sub);
    if (sub.subscription_status === "ACTIVE") return done("subscribed");
    if (sub.subscription_status === "BANK_APPROVAL_PENDING") return done("processing");
    return done("cancelled");
  } catch (e) {
    console.error("[billing/cashfree]", (e as Error).message);
    return done("processing");
  }
}

// Cashfree may post the creator back from its own site, which doesn't carry
// their session cookie; continue as a normal page load.
export function POST(request: NextRequest) {
  return NextResponse.redirect(request.url, 303);
}
