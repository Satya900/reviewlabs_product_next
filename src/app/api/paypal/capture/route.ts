import { after, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { captureOrder, completedCapture, PayPalError } from "@/lib/paypal";
import { recordPayPalCapture, runPostPaymentTasks } from "@/lib/fulfilment";

const schema = z.object({ orderId: z.uuid(), paypalOrderId: z.string().min(1).max(64) });

// Called when the buyer approves the payment in PayPal's window. Capturing is
// what moves the money; the reconcile job captures approved orders this call
// missed (closed tab, lost connection).
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const { orderId, paypalOrderId } = parsed.data;

  const admin = createAdminClient();
  const { data: order } = await admin.from("orders").select("id, paypal_order_id, status").eq("id", orderId).maybeSingle();
  if (!order || order.paypal_order_id !== paypalOrderId) return NextResponse.json({ error: "Order not found" }, { status: 404 });
  if (order.status === "paid") return NextResponse.json({ status: "paid" });

  try {
    const result = await captureOrder(paypalOrderId);
    const capture = completedCapture(result);
    if (capture) {
      const recorded = await recordPayPalCapture(paypalOrderId, capture);
      if (recorded?.newly_paid) after(() => runPostPaymentTasks(recorded.order_id));
      return NextResponse.json({ status: "paid" });
    }
    // PENDING (e.g. an eCheck or a review): PayPal's webhook settles it later.
    await admin.rpc("mark_paypal_order_attempted", { p_paypal_order_id: paypalOrderId, p_failed: false });
    return NextResponse.json({ status: "processing" });
  } catch (e) {
    // The card was declined: the buyer can pick another way to pay in the same window.
    if (e instanceof PayPalError && e.issue === "INSTRUMENT_DECLINED") return NextResponse.json({ status: "declined" });
    console.error("[paypal/capture]", (e as Error).message);
    await admin.rpc("mark_paypal_order_attempted", { p_paypal_order_id: paypalOrderId, p_failed: true });
    return NextResponse.json({ error: "We couldn't complete the payment. You haven't been charged; please try again." }, { status: 502 });
  }
}
