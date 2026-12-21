import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordPayPalCapture, runPostPaymentTasks } from "@/lib/fulfilment";
import { captureOrder, completedCapture, getOrder } from "@/lib/paypal";
import { isAuthorizedCron } from "@/lib/cron";
import { fetchAndSync, syncPlanPayments } from "@/lib/billing";
import { reconcileCashfree } from "@/lib/billing-cashfree";
import { subscriptionProvider } from "@/lib/plans";
import { syncAllAccounts } from "@/lib/autodm-runner";
import { sendTrialEmails } from "@/lib/trial-emails";
import { sendInvoiceEmails } from "@/lib/invoices";
import { processBroadcasts } from "@/lib/broadcasts";
import { env } from "@/lib/env";

export const maxDuration = 60;

// Catches anything a missed webhook or a crashed request left behind.
export async function GET(request: Request) {
  if (!isAuthorizedCron(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await reconcile());
}

async function reconcile() {
  const admin = createAdminClient();
  const now = Date.now();
  const summary = { checked: 0, recovered: 0, plansChecked: 0, postPaymentRetried: 0, autodmSent: 0, trialEmails: 0, invoicesIssued: 0, invoicesEmailed: 0, broadcastEmails: 0, errors: 0 };

  // 1. Unpaid orders 10 minutes to 3 hours old: ask PayPal what happened. An
  //    APPROVED order is one the buyer paid for whose capture call never
  //    arrived (closed tab): capture it now, within PayPal's 3-hour window.
  if (env.paypalEnabled()) {
    const { data: pending } = await admin
      .from("orders")
      .select("id, paypal_order_id")
      .in("status", ["created", "attempted", "failed"])
      .not("paypal_order_id", "is", null)
      .lt("created_at", new Date(now - 10 * 60_000).toISOString())
      .gt("created_at", new Date(now - 3 * 3600_000).toISOString())
      .order("created_at", { ascending: true })
      .limit(50);
    for (const order of pending ?? []) {
      summary.checked++;
      try {
        let ppOrder = await getOrder(order.paypal_order_id!);
        if (ppOrder.status === "APPROVED") ppOrder = await captureOrder(ppOrder.id);
        const capture = completedCapture(ppOrder);
        if (capture) {
          const result = await recordPayPalCapture(ppOrder.id, capture);
          if (result?.newly_paid) {
            summary.recovered++;
            await runPostPaymentTasks(result.order_id);
          }
        }
      } catch (e) {
        summary.errors++;
        console.error(`[reconcile] paypal order ${order.id}:`, (e as Error).message);
      }
    }
  }

  // 2. Paid orders whose receipt didn't go out.
  const { data: unsentReceipts } = await admin
    .from("orders")
    .select("id")
    .eq("status", "paid")
    .is("receipt_sent_at", null)
    .lt("paid_at", new Date(now - 5 * 60_000).toISOString())
    .limit(50);
  for (const { id: orderId } of unsentReceipts ?? []) {
    summary.postPaymentRetried++;
    await runPostPaymentTasks(orderId);
  }

  // 3. Paid plans past their paid period (missed renewal or cancel webhook):
  //    ask PayPal or Cashfree for the real state and any renewal payment it took.
  const { data: lapsed } = await admin
    .from("profiles")
    .select("id, subscription_id, plan_current_period_end")
    .in("plan", ["creator", "pro"])
    .eq("is_admin", false)
    .lt("plan_current_period_end", new Date(now - 3600_000).toISOString())
    .limit(50);
  for (const p of lapsed ?? []) {
    summary.plansChecked++;
    try {
      if (p.subscription_id && subscriptionProvider(p.subscription_id) === "cashfree") {
        await reconcileCashfree(p.subscription_id);
      } else if (p.subscription_id) {
        const sub = await fetchAndSync(p.subscription_id);
        await syncPlanPayments(sub, new Date(new Date(p.plan_current_period_end!).getTime() - 3 * 86_400_000));
      } else {
        // A plan granted by an admin without a subscription has simply run out.
        await admin.rpc("downgrade_to_free", { p_creator_id: p.id, p_status: "expired" });
      }
    } catch (e) {
      summary.errors++;
      console.error(`[reconcile] plan ${p.id}:`, (e as Error).message);
    }
  }

  // 4. Subscriptions started in the last 3 hours that aren't active yet (the
  //    creator approved on PayPal, or in Cashfree's checkout, but never came back,
  //    or paid an upgrade's order).
  const { data: started } = await admin
    .from("profiles")
    .select("subscription_id, pending_subscription_id")
    .or("plan_status.eq.created,pending_subscription_id.not.is.null")
    .gt("updated_at", new Date(now - 3 * 3600_000).toISOString())
    .limit(50);
  for (const p of started ?? []) {
    for (const id of [p.pending_subscription_id, p.subscription_id]) {
      if (!id) continue;
      try {
        if (subscriptionProvider(id) === "cashfree") {
          await reconcileCashfree(id);
          continue;
        }
        const sub = await fetchAndSync(id);
        if (sub.status === "ACTIVE" || sub.status === "APPROVED") await syncPlanPayments(sub, new Date(now - 86_400_000));
      } catch (e) {
        summary.errors++;
        console.error(`[reconcile] subscription ${id}:`, (e as Error).message);
      }
    }
  }

  // 5. Instagram comments a webhook missed (AutoDM).
  if (env.autodmEnabled()) {
    try {
      const dm = await syncAllAccounts(20_000);
      summary.autodmSent = dm.sent;
      summary.errors += dm.errors;
    } catch (e) {
      summary.errors++;
      console.error("[reconcile] autodm:", e);
    }
  }

  // 6. Free trial ending soon or ended: one email each.
  try {
    const t = await sendTrialEmails();
    summary.trialEmails = t.reminders + t.ended;
  } catch (e) {
    summary.errors++;
    console.error("[reconcile] trial emails:", e);
  }

  // 7. Invoices: plan payments still without one (e.g. paid before our
  //    GSTIN was set), then any invoice not yet emailed.
  try {
    const { data: issued, error } = await admin.rpc("issue_missing_invoices", { p_limit: 100 });
    if (error) throw new Error(error.message);
    summary.invoicesIssued = (issued as number) ?? 0;
    summary.invoicesEmailed = await sendInvoiceEmails();
  } catch (e) {
    summary.errors++;
    console.error("[reconcile] invoices:", e);
  }

  // 8. Email broadcasts still queued (e.g. held back by the daily cap).
  try {
    summary.broadcastEmails = (await processBroadcasts(15_000)).sent;
  } catch (e) {
    summary.errors++;
    console.error("[reconcile] broadcasts:", e);
  }

  // 9. Housekeeping: rate-limit windows older than a day are useless.
  await admin.from("rate_limits").delete().lt("window_start", new Date(now - 86_400_000).toISOString());

  return summary;
}
