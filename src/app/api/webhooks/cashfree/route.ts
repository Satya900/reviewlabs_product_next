import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";
import { getSubscription, verifyWebhookSignature, type CashfreeSubscriptionPayment } from "@/lib/cashfree";
import { completeCashfreeUpgrade, syncCashfreeSubscription } from "@/lib/billing-cashfree";
import { CASHFREE_UPGRADE_PREFIX } from "@/lib/plans";

type WebhookBody = {
  type: string;
  event_time?: string;
  data: {
    subscription_id?: string;
    subscription_details?: { subscription_id?: string };
    order?: { order_id?: string };
  } & Partial<CashfreeSubscriptionPayment>;
};

// Cashfree webhook: plan subscriptions of creators in India (status changes
// and charges) and the one-time orders of upgrades. Each event re-reads the
// subscription from Cashfree, so the payload's version doesn't matter. Other
// events are acknowledged and ignored.
export async function POST(request: Request) {
  if (!env.cashfreeEnabled()) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  // The signature covers the timestamp and the exact raw bytes Cashfree sent.
  const rawBody = await request.text();
  const timestamp = request.headers.get("x-webhook-timestamp") ?? "";
  const signature = request.headers.get("x-webhook-signature") ?? "";
  if (!timestamp || !signature || !verifyWebhookSignature(rawBody, timestamp, signature)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const body = JSON.parse(rawBody) as WebhookBody;
  // Retries resend the same body.
  const eventId = `cashfree:${crypto.createHash("sha256").update(rawBody).digest("hex").slice(0, 40)}`;
  const admin = createAdminClient();

  // Store each event once and skip processed ones.
  await admin
    .from("webhook_events")
    .upsert({ event_id: eventId, event_type: body.type, payload: body }, { onConflict: "event_id", ignoreDuplicates: true });
  const { data: stored } = await admin.from("webhook_events").select("processed_at").eq("event_id", eventId).single();
  if (stored?.processed_at) return NextResponse.json({ ok: true, duplicate: true });

  try {
    await handleEvent(body);
    await admin.from("webhook_events").update({ processed_at: new Date().toISOString(), error: null }).eq("event_id", eventId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = (e as Error).message;
    console.error(`[webhook/cashfree] ${body.type} ${eventId}:`, message);
    await admin.from("webhook_events").update({ error: message }).eq("event_id", eventId);
    // Non-2xx makes Cashfree retry; the handlers are idempotent.
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}

async function handleEvent(body: WebhookBody) {
  const { type, data } = body;
  if (type.startsWith("SUBSCRIPTION_")) {
    const id = data.subscription_details?.subscription_id ?? data.subscription_id;
    if (!id) return;
    const sub = await getSubscription(id);
    const charged = type === "SUBSCRIPTION_PAYMENT_SUCCESS" && data.payment_id && data.payment_type ? (data as CashfreeSubscriptionPayment) : null;
    await syncCashfreeSubscription(sub, charged);
    return;
  }
  // One-time orders: only an upgrade's prorated part, for now.
  const orderId = data.order?.order_id;
  if (type.startsWith("PAYMENT_") && orderId?.startsWith(CASHFREE_UPGRADE_PREFIX)) await completeCashfreeUpgrade(orderId);
}
