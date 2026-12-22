import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatMoney } from "@/lib/money";
import { PageTitle, Panel, Stat } from "@/components/ui";
import { LedgerTable } from "@/components/ledger-table";
import type { LedgerEntry } from "@/lib/types";
import { CountryForm, EmailVerificationControls, PausePayoutsForm, PlanForm } from "../../forms";
import { subscriptionProvider } from "@/lib/plans";
import { currentTier } from "@/lib/plans";
import { hasCreatorPlan } from "@/lib/plans";
import { Badge } from "@/components/ui";

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export default async function AdminCreator({ params }: PageProps<"/admin/creators/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const db = createAdminClient();
  const [{ data: p }, { data: balance }, { data: entries }] = await Promise.all([
    db.from("profiles").select("*").eq("id", id).maybeSingle(),
    db.from("creator_balances").select("gross_sales_paise").eq("creator_id", id).maybeSingle(),
    db.from("ledger_entries").select("*").eq("creator_id", id).order("created_at", { ascending: false }).limit(300),
  ]);
  if (!p) notFound();
  const money = (minor: number) => formatMoney(minor, "INR"); // ledger amounts are rupees

  return (
    <>
      <div className="space-y-1">
        <Link href="/admin" className="link text-[14px]">← Back to creators</Link>
        <PageTitle sub={p.email}>{p.name || p.email}</PageTitle>
      </div>
      {!p.email_verified_at && !p.is_admin && (
        <Panel title="Email not verified" aside={<Badge status="pending" label="Pending" />}>
          <p className="mb-4 text-[14px] text-body">Until they verify {p.email}, they can build pages but can&apos;t publish them.</p>
          <EmailVerificationControls creatorId={p.id} />
        </Panel>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Gross sales" value={money(Number(balance?.gross_sales_paise ?? 0))} sub="All time, in rupees credited" />
        <Stat label="PayPal" value={p.paypal_email ?? "Not connected"} sub={p.paypal_connected_at ? `Since ${dateFmt.format(new Date(p.paypal_connected_at))}` : "Their pages can't take orders"} />
        <Stat label="Plan" value={currentTier(p)} sub={p.plan_interval ? `Billed ${p.plan_interval}ly` : undefined} />
      </div>
      <Panel title="Plan" aside={<Badge status={hasCreatorPlan(p) ? "live" : "archived"} label={p.is_admin ? "Admin" : hasCreatorPlan(p) ? "Creator" : "Free"} />}>
        <p className="mb-4 text-[14px] text-body">
          Status: {p.plan_status}
          {p.plan_current_period_end ? `, until ${dateFmt.format(new Date(p.plan_current_period_end))}` : ""}
          {p.subscription_id ? ` · ${subscriptionProvider(p.subscription_id) === "razorpay" ? "Razorpay" : "PayPal"} ${p.subscription_id}` : ""}
        </p>
        {!p.is_admin && <PlanForm creatorId={p.id} onPaidPlan={hasCreatorPlan(p)} hasSubscription={Boolean(p.subscription_id)} />}
      </Panel>
      <Panel title="Country">
        <p className="mb-4 text-[14px] text-body">{p.phone ? `Phone ${p.phone}. ` : ""}Changing the country doesn&apos;t move an existing subscription.</p>
        <CountryForm creatorId={p.id} country={p.residence_country} />
      </Panel>
      <Panel title="Payouts" aside={p.payouts_paused ? <Badge status="failed" label="Paused" /> : null}>
        <div className="mb-4 space-y-1 text-[14px] text-body">
          <p>PAN: <span className="font-mono">{p.pan ?? "not added"}</span></p>
          <p>
            Pays to:{" "}
            {p.payout_account_number
              ? `${p.payout_account_name}, A/c ${p.payout_account_number}, ${p.payout_ifsc}${p.payout_bank_name ? ` (${p.payout_bank_name})` : ""}`
              : p.payout_upi
                ? `UPI ${p.payout_upi}`
                : "no bank account or UPI added"}
          </p>
        </div>
        <PausePayoutsForm creatorId={p.id} paused={Boolean(p.payouts_paused)} />
      </Panel>
      <h2 className="text-[20px] font-semibold">Ledger</h2>
      <LedgerTable entries={(entries ?? []) as LedgerEntry[]} currency="INR" />
    </>
  );
}
