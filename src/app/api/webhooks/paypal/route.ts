import { after, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refundCaptureId, verifyWebhook, type PayPalCapture, type PayPalWebhookEvent } from "@/lib/paypal";
import { recordPayPalCapture, runPostPaymentTasks } from "@/lib/fulfilment";
import { decimalStringToMinor } from "@/lib/money";
import { env } from "@/lib/env";
import { fetchAndSync, recordPlanPayment } from "@/lib/billing";
import { getSubscription } from "@/lib/paypal";

// PayPal webhook.
// - Buyer payments: captures and refunds. Orders are also settled by the
//   capture call and the reconcile job, so a missed delivery only delays
//   things. Refunds are only seen here: creators issue them in their own PayPal.
// - Plans: subscription changes and their payments (PAYMENT.SALE.*).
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

type Link = { rel: string; href: string };

async function handleEvent(event: PayPalWebhookEvent) {
  const admin = createAdminClient();
  switch (event.event_type) {
    case "PAYMENT.CAPTURE.COMPLETED": {
      const capture = event.resource as unknown as PayPalCapture & { supplementary_data?: { related_ids?: { order_id?: string } } };
      const paypalOrderId = capture.supplementary_data?.related_ids?.order_id;
      if (!paypalOrderId) return;
      const result = await recordPayPalCapture(paypalOrderId, capture);
      if (result?.newly_paid) after(() => runPostPaymentTasks(result.order_id));
      return;
    }
    case "PAYMENT.CAPTURE.DENIED": {
      const capture = event.resource as { supplementary_data?: { related_ids?: { order_id?: string } } };
      const paypalOrderId = capture.supplementary_data?.related_ids?.order_id;
      if (paypalOrderId) await admin.rpc("mark_paypal_order_attempted", { p_paypal_order_id: paypalOrderId, p_failed: true });
      return;
    }
    case "PAYMENT.CAPTURE.REFUNDED": {
      // The resource is the refund; its "up" link names the capture.
      const refund = event.resource as { id: string; status: string; amount: { value: string }; links?: Link[] };
      const captureId = refundCaptureId(refund);
      const amount = decimalStringToMinor(refund.amount.value);
      if (!captureId || !amount) return;
      const { error } = await admin.rpc("record_paypal_refund", { p_refund_id: refund.id, p_capture_id: captureId, p_amount_minor: amount, p_status: refund.status });
      if (error) throw new Error(error.message);
      return;
    }
    case "PAYMENT.CAPTURE.REVERSED": {
      // A chargeback or reversal: the money went back to the buyer. The
      // resource links to its capture, or is the capture itself.
      const resource = event.resource as { id: string; amount: { value: string }; links?: Link[] };
      const captureId = refundCaptureId(resource) ?? resource.id;
      const amount = decimalStringToMinor(resource.amount.value);
      if (!amount) return;
      const { error } = await admin.rpc("record_paypal_refund", { p_refund_id: `reversal:${resource.id}`, p_capture_id: captureId, p_amount_minor: amount, p_status: "COMPLETED" });
      if (error) throw new Error(error.message);
      return;
    }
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
