import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatMoney } from "@/lib/money";
import { PageTitle, Stat, buttonClass, cx, tableClass } from "@/components/ui";
import { currentTier } from "@/lib/plans";
import { attributionLabel, type Attribution } from "@/lib/ad-click";

export default async function AdminCreators() {
  await requireAdmin();
  const db = createAdminClient();
  const [{ data: profiles }, { data: balances }] = await Promise.all([
    db.from("profiles").select("id, email, name, is_admin, plan, plan_status, plan_current_period_end, store_currency, paypal_email, email_verified_at, signup_attribution, created_at").order("created_at"),
    db.from("creator_balances").select("creator_id, gross_sales_paise"),
  ]);
  const { data: subPayments } = await db.from("subscription_payments").select("creator_id, amount_paise, currency").in("status", ["captured", "authorized"]);
  // Plan revenue in US dollars (payments from before the switch were in rupees).
  const planRevenue = (subPayments ?? []).filter((r) => r.currency === "USD").reduce((s, r) => s + r.amount_paise, 0);
  const creatorCount = (profiles ?? []).filter((p) => { const t = currentTier(p); return !p.is_admin && (t === "creator" || t === "pro"); }).length;
  const trialCount = (profiles ?? []).filter((p) => !p.is_admin && currentTier(p) === "trial").length;
  // Which ads bring signups and paying creators (last ad click before signup).
  const paidCreators = new Set((subPayments ?? []).map((r) => r.creator_id));
  const funnel = new Map<string, { signups: number; paid: number; last: string }>();
  for (const p of profiles ?? []) {
    if (p.is_admin) continue;
    const key = attributionLabel(p.signup_attribution as Attribution | null);
    const row = funnel.get(key) ?? { signups: 0, paid: 0, last: p.created_at };
    row.signups++;
    if (paidCreators.has(p.id)) row.paid++;
    if (p.created_at > row.last) row.last = p.created_at;
    funnel.set(key, row);
  }
  const funnelRows = [...funnel.entries()].sort((a, b) => b[1].signups - a[1].signups);
  const balanceBy = new Map((balances ?? []).map((b) => [b.creator_id, b]));

  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle sub="Sales are paid straight to each creator's PayPal; nothing is owed to creators.">Creators</PageTitle>
        <Link href="/admin/creators/new" className={buttonClass.primary}>Add creator</Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Paying creators (Creator + Pro)" value={creatorCount} sub={`${trialCount} on free trial`} />
        <Stat label="Plan revenue (all time)" value={formatMoney(planRevenue, "USD")} />
        <Stat label="Paying share" value={creatorCount + trialCount ? `${Math.round((creatorCount / (creatorCount + trialCount)) * 100)}%` : "-"} sub="Paying creators of paying + trial" />
      </div>
      <div className={tableClass.wrap}>
        <table className={`${tableClass.table} min-w-[560px]`}>
          <thead>
            <tr>
              <th className={tableClass.th}>Signups by source / medium / campaign</th>
              <th className={`${tableClass.th} text-right`}>Signups</th>
              <th className={`${tableClass.th} text-right`}>Paid</th>
              <th className={`${tableClass.th} text-right`}>Paid rate</th>
              <th className={`${tableClass.th} text-right`}>Latest signup</th>
            </tr>
          </thead>
          <tbody>
            {funnelRows.map(([label, r]) => (
              <tr key={label}>
                <td className={tableClass.td}>{label}</td>
                <td className={cx(tableClass.td, "num text-right")}>{r.signups}</td>
                <td className={cx(tableClass.td, "num text-right")}>{r.paid}</td>
                <td className={cx(tableClass.td, "num text-right")}>{Math.round((r.paid / r.signups) * 100)}%</td>
                <td className={cx(tableClass.td, "num text-right")}>{new Date(r.last).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={tableClass.wrap}>
        <table className={`${tableClass.table} min-w-[720px]`}>
          <thead>
            <tr>
              <th className={tableClass.th}>Creator</th>
              <th className={tableClass.th}>PayPal</th>
              <th className={tableClass.th}>Plan</th>
              <th className={`${tableClass.th} text-right`}>Gross sales</th>
            </tr>
          </thead>
          <tbody>
            {(profiles ?? []).map((p) => {
              const b = balanceBy.get(p.id);
              return (
                <tr key={p.id}>
                  <td className={tableClass.td}>
                    <Link href={`/admin/creators/${p.id}`} className="font-semibold">{p.name || p.email}</Link>
                    <p className="text-[13px] text-muted">
                      {p.email}{p.is_admin ? " (admin)" : ""}
                      {!p.email_verified_at && !p.is_admin && <span className="ml-2 font-medium text-accent-yellow">Email not verified</span>}
                    </p>
                    {!p.is_admin && <p className="text-[12px] text-muted">From: {attributionLabel(p.signup_attribution as Attribution | null)}</p>}
                  </td>
                  <td className={tableClass.td}>
                    {p.paypal_email ?? <span className="font-medium text-accent-yellow">Not connected</span>}
                  </td>
                  <td className={tableClass.td}>{p.is_admin ? "Admin" : { pro: `Pro (${p.plan_status})`, creator: `Creator (${p.plan_status})`, trial: "Trial", none: "No plan (offline)" }[currentTier(p)]}</td>
                  <td className={cx(tableClass.td, "num text-right")}>{formatMoney(Number(b?.gross_sales_paise ?? 0), p.store_currency)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
