import { NextResponse, type NextRequest } from "next/server";
import { getProfile } from "@/lib/auth";
import { fetchAndSync, syncPlanPayments } from "@/lib/billing";

// PayPal sends the creator back here after they approve a subscription
// (?subscription_id=I-…). The webhook does the same work; this makes the plan
// turn on as soon as they land.
export async function GET(request: NextRequest) {
  const done = (status: string) => NextResponse.redirect(new URL(`/dashboard/billing?paypal=${status}`, request.url));
  const profile = await getProfile();
  if (!profile) return NextResponse.redirect(new URL("/login?next=/dashboard/billing", request.url));

  const id = request.nextUrl.searchParams.get("subscription_id") ?? "";
  // Their subscription, or the pending Pro subscription of an upgrade.
  if (!id || (id !== profile.subscription_id && id !== profile.pending_subscription_id)) return done("unknown");

  try {
    const sub = await fetchAndSync(id);
    // The first charge (or an upgrade's prorated part), if PayPal has taken it already.
    await syncPlanPayments(sub, new Date(Date.now() - 86_400_000)).catch((e) => console.error("[billing/return] payments", (e as Error).message));
    return done(sub.status === "ACTIVE" || sub.status === "APPROVED" ? "subscribed" : "processing");
  } catch (e) {
    console.error("[billing/return]", (e as Error).message);
    return done("processing");
  }
}
