import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { verifyWebhook, type PayPalWebhookEvent } from "@/lib/paypal";
import { decimalStringToMinor } from "@/lib/money";
import { env } from "@/lib/env";
import { fetchAndSync, recordPlanPayment } from "@/lib/billing";
import { getSubscription } from "@/lib/paypal";

// PayPal webhook, for plans: subscription changes and their payments
// (PAYMENT.SALE.*). Buyers pay through Razorpay, not PayPal.
export async function POST(request: Request) {
  if (!env.paypalEnabled() || !process.env.PAYPAL_WEBHOOK_ID) return NextResponse.json({ error: "Not configured" }, { status: 503 });
  const rawBody = await request.text();
  let event: PayPalWebhookEvent;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }
  let genuine = false;
  try {
    genuine = await verifyWebhook(request.headers, event);
  } catch (e) {
    // PayPal unreachable: a 5xx makes PayPal retry the delivery.
    console.error("[webhook/paypal] verify:", (e as Error).message);
    return NextResponse.json({ error: "Verification unavailable" }, { status: 503 });
  }
  if (!genuine) return NextResponse.json({ error: "Invalid signature" }, { status: 400 });

  const admin = createAdminClient();
  const eventId = `paypal:${event.id}`;
  await admin
    .from("webhook_events")
    .upsert({ event_id: eventId, event_type: event.event_type, payload: event }, { onConflict: "event_id", ignoreDuplicates: true });
  const { data: stored } = await admin.from("webhook_events").select("processed_at").eq("event_id", eventId).single();
  if (stored?.processed_at) return NextResponse.json({ ok: true, duplicate: true });

  try {
    await handleEvent(event);
    await admin.from("webhook_events").update({ processed_at: new Date().toISOString(), error: null }).eq("event_id", eventId);
    return NextResponse.json({ ok: true });
  } catch (e) {
    const message = (e as Error).message;
    console.error(`[webhook/paypal] ${event.event_type} ${event.id}:`, message);
    await admin.from("webhook_events").update({ error: message }).eq("event_id", eventId);
    return NextResponse.json({ error: "Processing failed" }, { status: 500 });
  }
}

async function handleEvent(event: PayPalWebhookEvent) {
  switch (event.event_type) {
    case "BILLING.SUBSCRIPTION.ACTIVATED":
    case "BILLING.SUBSCRIPTION.UPDATED":
    case "BILLING.SUBSCRIPTION.RE-ACTIVATED":
    case "BILLING.SUBSCRIPTION.SUSPENDED":
    case "BILLING.SUBSCRIPTION.CANCELLED":
    case "BILLING.SUBSCRIPTION.EXPIRED":
    case "BILLING.SUBSCRIPTION.PAYMENT.FAILED": {
      // Events arrive out of order; the subscription as it is now is what counts.
      const id = (event.resource as { id?: string }).id;
      if (id) await fetchAndSync(id);
      return;
    }
    case "PAYMENT.SALE.COMPLETED": {
      // A plan payment: the first charge, a renewal or an upgrade's prorated part.
      const sale = event.resource as { id: string; state: string; billing_agreement_id?: string; amount: { total: string; currency: string }; create_time: string };
      const amount = decimalStringToMinor(sale.amount.total);
      if (!sale.billing_agreement_id || sale.state !== "completed" || !amount) return;
      const sub = await getSubscription(sale.billing_agreement_id);
      await recordPlanPayment(sub, { id: sale.id, amountMinor: amount, currency: sale.amount.currency, time: sale.create_time });
      await fetchAndSync(sub.id);
      return;
    }
    default:
      return;
  }
}
