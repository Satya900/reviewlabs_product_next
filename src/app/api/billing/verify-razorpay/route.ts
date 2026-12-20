import { NextResponse } from "next/server";
import { z } from "zod";
import { getProfile } from "@/lib/auth";
import { getPayment, getSubscription, verifySubscriptionSignature } from "@/lib/razorpay";
import { recordRazorpayPlanPayment, syncRazorpaySubscription } from "@/lib/billing-razorpay";

const schema = z.object({
  razorpay_payment_id: z.string().min(1),
  razorpay_subscription_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});

// Called after the creator authorises a Razorpay subscription in Checkout
// (creators in India). Webhooks stay the source of truth; this makes the plan
// turn on straight away.
export async function POST(request: Request) {
  const profile = await getProfile();
  if (!profile) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { razorpay_payment_id, razorpay_subscription_id, razorpay_signature } = parsed.data;

  // Their subscription, or the pending Pro subscription of an upgrade.
  if (profile.subscription_id !== razorpay_subscription_id && profile.pending_subscription_id !== razorpay_subscription_id) {
    return NextResponse.json({ error: "Subscription does not belong to this account" }, { status: 403 });
  }
  if (!verifySubscriptionSignature(razorpay_payment_id, razorpay_subscription_id, razorpay_signature)) {
    return NextResponse.json({ error: "Signature mismatch" }, { status: 400 });
  }

  try {
    const sub = await getSubscription(razorpay_subscription_id);
    // The first charge (or an upgrade's upfront part) comes back through Checkout.
    await recordRazorpayPlanPayment(sub, await getPayment(razorpay_payment_id));
    await syncRazorpaySubscription(sub);
    return NextResponse.json({ status: sub.status });
  } catch (e) {
    console.error("[billing/verify-razorpay]", (e as Error).message);
    return NextResponse.json({ status: "processing" });
  }
}
