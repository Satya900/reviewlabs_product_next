import Link from "next/link";
import { requirePlan } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/money";
import { Notice, PageTitle, Stat } from "@/components/ui";
import { LedgerTable } from "@/components/ledger-table";
import { PayoutsTable } from "@/components/payouts-table";
import { PAYOUT_HOLD_DAYS, PAYOUT_MIN_PAISE, nextPayoutDate } from "@/lib/bank-details";
import type { LedgerEntry, Payout } from "@/lib/types";

const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

// What each sale earned (the sale, the payment gateway's charge, any platform
// fee, refunds) and the weekly payouts of the balance.
export default async function EarningsPage() {
  const profile = await requirePlan();
  const supabase = await createClient();
  const [{ data: balance }, { data: entries }, { data: payouts }] = await Promise.all([
    supabase.from("creator_balances").select("balance_paise, available_paise, paid_out_paise").eq("creator_id", profile.id).maybeSingle(),
    supabase.from("ledger_entries").select("*").eq("creator_id", profile.id).order("created_at", { ascending: false }).limit(300),
    supabase.from("payouts").select("*").eq("creator_id", profile.id).order("created_at", { ascending: false }).limit(50),
  ]);
  const list = (entries ?? []) as LedgerEntry[];
  // The ledger is in rupees: what Razorpay credited for each dollar sale.
  const money = (minor: number) => formatMoney(minor, "INR");
  const total = Number(balance?.balance_paise ?? 0);
  const available = Number(balance?.available_paise ?? 0);
  const hasDetails = Boolean(profile.pan && (profile.payout_account_number || profile.payout_upi));
  const next = dayFmt.format(nextPayoutDate());

  return (
    <>
      <PageTitle sub={`Buyers pay in US dollars through Razorpay, which converts each sale to rupees. Every Monday we pay your earnings from sales at least ${PAYOUT_HOLD_DAYS} days old, after the payment gateway's charge and any refunds, to your Indian bank account or UPI ID once they reach ${money(PAYOUT_MIN_PAISE)}.`}>
        Earnings
      </PageTitle>
      {!hasDetails && (
        <Notice tone="warn">
          <Link href="/dashboard/settings#payouts" className="link">Add your PAN and bank account or UPI ID</Link> so we can pay you.
        </Notice>
      )}
      {profile.payouts_paused && <Notice tone="warn">Your payouts are paused. Write to us to find out why.</Notice>}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Ready for the next payout" value={money(Math.max(available, 0))} sub={available >= PAYOUT_MIN_PAISE ? `Paid on ${next}` : `Paid once it reaches ${money(PAYOUT_MIN_PAISE)}`} />
        <Stat label="On hold" value={money(Math.max(total - available, 0))} sub={`Sales from the last ${PAYOUT_HOLD_DAYS} days`} />
        <Stat label="Paid out" value={money(Number(balance?.paid_out_paise ?? 0))} sub="All time" />
      </div>
      <h2 className="text-[20px] font-semibold">Payouts</h2>
      <PayoutsTable payouts={(payouts ?? []) as Payout[]} />
      <h2 className="text-[20px] font-semibold">All transactions</h2>
      <LedgerTable entries={list} currency="INR" />
    </>
  );
}
