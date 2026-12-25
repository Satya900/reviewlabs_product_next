import { requirePlan } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/money";
import { PageTitle, Stat } from "@/components/ui";
import { LedgerTable } from "@/components/ledger-table";
import type { LedgerEntry } from "@/lib/types";

// What each sale earned: the sale, the payment gateway's charge, any platform
// fee and refunds. The balance is paid out weekly.
export default async function EarningsPage() {
  const profile = await requirePlan();
  const supabase = await createClient();
  const [{ data: balance }, { data: entries }] = await Promise.all([
    supabase.from("creator_balances").select("gross_sales_paise").eq("creator_id", profile.id).maybeSingle(),
    supabase.from("ledger_entries").select("*").eq("creator_id", profile.id).order("created_at", { ascending: false }).limit(300),
  ]);
  const list = (entries ?? []) as LedgerEntry[];
  const sum = (type: LedgerEntry["entry_type"]) => list.filter((e) => e.entry_type === type).reduce((s, e) => s + e.amount_paise, 0);
  // The ledger is in rupees: what Razorpay credited for each dollar sale.
  const money = (minor: number) => formatMoney(minor, "INR");

  return (
    <>
      <PageTitle sub="Buyers pay in US dollars through Razorpay, which converts each sale to rupees. Your earnings, after the payment gateway's charge and any refunds, are paid to your Indian bank account every week.">
        Earnings
      </PageTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Gross sales" value={money(Number(balance?.gross_sales_paise ?? 0))} sub="All time" />
        <Stat label="Payment gateway charges" value={money(-sum("gateway_fee"))} sub="Last 300 transactions" />
        <Stat label="Refunded" value={money(-sum("refund"))} sub="Last 300 transactions" />
      </div>
      <h2 className="text-[20px] font-semibold">All transactions</h2>
      <LedgerTable entries={list} currency="INR" />
    </>
  );
}
