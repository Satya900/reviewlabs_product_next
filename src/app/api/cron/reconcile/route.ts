import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordCapturedPayment, runPostPaymentTasks } from "@/lib/fulfilment";
import { listRefunds, orderPayments } from "@/lib/razorpay";
import { isAuthorizedCron } from "@/lib/cron";
import { fetchAndSync, syncPlanPayments } from "@/lib/billing";
import { reconcileRazorpaySubscription } from "@/lib/billing-razorpay";
import { subscriptionProvider } from "@/lib/plans";
import { syncAllAccounts } from "@/lib/autodm-runner";
import { runWeeklyPayouts, syncOpenPayouts } from "@/lib/payouts";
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
  const summary = { checked: 0, recovered: 0, refundsSynced: 0, payoutsSent: 0, payoutsSynced: 0, plansChecked: 0, postPaymentRetried: 0, autodmSent: 0, trialEmails: 0, invoicesIssued: 0, invoicesEmailed: 0, broadcastEmails: 0, errors: 0 };

  if (env.razorpayEnabled()) {
    // 1. Unpaid orders 10 minutes to 3 days old: ask Razorpay what happened
    //    (the buyer paid but closed the tab, and the webhook never arrived).
    const { data: pending } = await admin
      .from("orders")
      .select("id, razorpay_order_id")
      .in("status", ["created", "attempted", "failed"])
      .not("razorpay_order_id", "is", null)
      .lt("created_at", new Date(now - 10 * 60_000).toISOString())
      .gt("created_at", new Date(now - 3 * 86_400_000).toISOString())
      .order("created_at", { ascending: true })
      .limit(50);
    for (const order of pending ?? []) {
      summary.checked++;
      try {
        const captured = (await orderPayments(order.razorpay_order_id!)).find((p) => p.status === "captured");
        if (captured) {
          const result = await recordCapturedPayment(captured);
          if (result?.newly_paid) {
            summary.recovered++;
            await runPostPaymentTasks(result.order_id);
          }
        }
      } catch (e) {
        summary.errors++;
        console.error(`[reconcile] order ${order.id}:`, (e as Error).message);
      }
    }

    // 1b. Refunds from the last 3 days (including ones made in Razorpay's
    //     dashboard) whose webhook never arrived. record_refund is idempotent
    //     and ignores payments that aren't ours.
    const from = Math.floor((now - 3 * 86_400_000) / 1000);
    for (let skip = 0; skip < 500; skip += 100) {
      let items;
      try {
        items = await listRefunds(from, skip);
      } catch (e) {
        summary.errors++;
        console.error("[reconcile] list refunds:", (e as Error).message);
        break;
      }
      for (const refund of items) {
        const notes = refund.notes && !Array.isArray(refund.notes) ? refund.notes : {};
        const { error } = await admin.rpc("record_refund", {
          p_razorpay_refund_id: refund.id,
          p_razorpay_payment_id: refund.payment_id,
          p_amount_paise: refund.amount,
          p_status: refund.status,
          p_reason: notes.reason ?? null,
        });
        if (error) {
          summary.errors++;
          console.error(`[reconcile] refund ${refund.id}:`, error.message);
        } else {
          summary.refundsSynced++;
        }
      }
      if (items.length < 100) break;
    }
  }

  // 1c. Creator payouts (RazorpayX only): bring open payouts up to date, then
  //     the Monday run, which pays each due creator once a week.
  try {
    const synced = await syncOpenPayouts();
    summary.payoutsSynced += synced.synced;
    summary.errors += synced.errors;
    const weekly = await runWeeklyPayouts(now);
    summary.payoutsSent += weekly.paid;
    summary.errors += weekly.errors;
  } catch (e) {
    summary.errors++;
    console.error("[reconcile] payouts:", (e as Error).message);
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
  //    ask PayPal or Razorpay for the real state and any renewal payment it took.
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
      if (p.subscription_id && subscriptionProvider(p.subscription_id) === "razorpay") {
        await reconcileRazorpaySubscription(p.subscription_id);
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
  //    creator approved on PayPal, or in Razorpay Checkout, but never came back).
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
        if (subscriptionProvider(id) === "razorpay") {
          await reconcileRazorpaySubscription(id);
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
