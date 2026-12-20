import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { verifyWebhookSignature, type RazorpayPaymentEntity, type RazorpaySubscription } from "@/lib/razorpay";
import { syncRazorpaySubscription } from "@/lib/billing-razorpay";

type WebhookBody = {
  event: string;
  payload: {
    payment?: { entity: RazorpayPaymentEntity };
    subscription?: { entity: RazorpaySubscription };
  };
};

// Razorpay webhook: plan subscriptions of creators in India (their changes
// and renewal charges). Other events are acknowledged and ignored.
export async function POST(request: Request) {
  if (!env.razorpayEnabled() || !process.env.RAZORPAY_WEBHOOK_SECRET) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  // The signature covers the exact raw bytes Razorpay sent.
  const rawBody = await request.text();
  const signature = request.headers.get("x-razorpay-signature") ?? "";
  if (!signature || !verifyWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const body = JSON.parse(rawBody) as WebhookBody;
  const eventId = `razorpay:${
    request.headers.get("x-razorpay-event-id") ?? `${body.event}:${body.payload.payment?.entity.id ?? body.payload.subscription?.entity.id}`
  }`;
  const admin = createAdminClient();

  // Razorpay retries deliveries; store each event once and skip processed ones.
  await admin
    .from("webhook_events")
    .upsert({ event_id: eventId, event_type: body.event, payload: body }, { onConflict: "event_id", ignoreDuplicates: true });
  const { data: stored } = await admin.from("webhook_events").select("processed_at").eq("event_id", eventId).single();
  if (stored?.processed_at) return NextResponse.json({ ok: true, duplicate: true });

  try {
    await handleEvent(body);
    await admin.from("webhook_events").update({ processed_at: new Date().toISOString(), error: null }).eq("event_id", eventId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = (e as Error).message;
    console.error(`[webhook/razorpay] ${body.event} ${eventId}:`, message);
    await admin.from("webhook_events").update({ error: message }).eq("event_id", eventId);
    // Non-2xx makes Razorpay retry; the handlers are idempotent.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}

async function handleEvent(body: WebhookBody) {
  switch (body.event) {
    case "subscription.authenticated":
    case "subscription.activated":
    case "subscription.charged":
    case "subscription.resumed":
    case "subscription.pending":
    case "subscription.halted":
    case "subscription.cancelled":
    case "subscription.completed": {
      const sub = body.payload.subscription?.entity;
      if (!sub) return;
      const payment = body.event === "subscription.charged" ? body.payload.payment?.entity : null;
      await syncRazorpaySubscription(sub, payment);
      return;
    }
    default:
      return;
  }
}
