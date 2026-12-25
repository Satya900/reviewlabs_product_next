import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { verifyWebhookSignature, type RazorpayPaymentEntity, type RazorpayRefundEntity, type RazorpaySubscription } from "@/lib/razorpay";
import { syncRazorpaySubscription } from "@/lib/billing-razorpay";
import { recordCapturedPayment, runPostPaymentTasks } from "@/lib/fulfilment";

type WebhookBody = {
  event: string;
  payload: {
    payment?: { entity: RazorpayPaymentEntity };
    refund?: { entity: RazorpayRefundEntity };
    subscription?: { entity: RazorpaySubscription };
  };
};

// Razorpay webhook: buyers' payments and refunds on creators' stores, and
// creators' plan subscriptions (changes and renewal charges). Other events are
// acknowledged and ignored.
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
    request.headers.get("x-razorpay-event-id") ?? `${body.event}:${body.payload.refund?.entity.id ?? body.payload.payment?.entity.id ?? body.payload.subscription?.entity.id}`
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
  const admin = createAdminClient();
  const payment = body.payload.payment?.entity;
  const refund = body.payload.refund?.entity;
  switch (body.event) {
    // Store orders. A subscription's payments come through here too; their
    // orders aren't ours, so mark_order_paid ignores them.
    case "payment.captured":
    case "order.paid": {
      if (!payment?.order_id || payment.status !== "captured") return;
      const result = await recordCapturedPayment(payment);
      if (result?.newly_paid) after(() => runPostPaymentTasks(result.order_id));
      return;
    }
    case "payment.authorized":
    case "payment.failed": {
      if (payment?.order_id) {
        await admin.rpc("mark_order_attempted", { p_razorpay_order_id: payment.order_id, p_failed: body.event === "payment.failed" });
      }
      return;
    }
    case "refund.created":
    case "refund.processed":
    case "refund.failed": {
      if (!refund) return;
      const status = body.event === "refund.processed" ? "processed" : body.event === "refund.failed" ? "failed" : "pending";
      const reason = refund.notes && !Array.isArray(refund.notes) ? (refund.notes.reason ?? null) : null;
      const { error } = await admin.rpc("record_refund", {
        p_razorpay_refund_id: refund.id,
        p_razorpay_payment_id: refund.payment_id,
        p_amount_paise: refund.amount,
        p_status: status,
        p_reason: reason,
      });
      if (error) throw new Error(error.message);
      return;
    }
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
      await syncRazorpaySubscription(sub, body.event === "subscription.charged" ? payment : null);
      return;
    }
    default:
      return;
  }
}
