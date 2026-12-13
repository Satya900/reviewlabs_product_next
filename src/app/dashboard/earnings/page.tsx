import { requirePlan } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/money";
import { PageTitle, Stat } from "@/components/ui";
import { LedgerTable } from "@/components/ledger-table";
import type { LedgerEntry } from "@/lib/types";

// Buyers pay straight into the creator's PayPal, so there's nothing to
// withdraw: this shows what was sold, PayPal's fees and refunds.
export default async function EarningsPage() {
  const profile = await requirePlan();
  const supabase = await createClient();
  const [{ data: balance }, { data: entries }] = await Promise.all([
    supabase.from("creator_balances").select("gross_sales_paise").eq("creator_id", profile.id).maybeSingle(),
    supabase.from("ledger_entries").select("*").eq("creator_id", profile.id).order("created_at", { ascending: false }).limit(300),
  ]);
  const list = (entries ?? []) as LedgerEntry[];
  const sum = (type: LedgerEntry["entry_type"]) => list.filter((e) => e.entry_type === type).reduce((s, e) => s + e.amount_paise, 0);
  const money = (minor: number) => formatMoney(minor, profile.store_currency);

  return (
    <>
      <PageTitle sub="Buyers pay straight into your PayPal account, so there are no payouts to request. Refunds are made from your PayPal.">
        Earnings
      </PageTitle>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Gross sales" value={money(Number(balance?.gross_sales_paise ?? 0))} sub="All time" />
        <Stat label="PayPal fees" value={money(-sum("gateway_fee"))} sub="Last 300 transactions" />
        <Stat label="Refunded" value={money(-sum("refund"))} sub="Last 300 transactions" />
      </div>
      <h2 className="text-[20px] font-semibold">All transactions</h2>
      <LedgerTable entries={list} currency={profile.store_currency} />
    </>
  );
}
