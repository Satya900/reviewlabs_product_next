import Link from "next/link";
import { requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatPaise } from "@/lib/money";
import { EmptyState, Notice, PageTitle, Stat, buttonClass, tableClass } from "@/components/ui";
import { CopyButton } from "@/components/copy-button";
import { PayoutsTable } from "@/components/payouts-table";
import { duePayouts, payoutsEnabled } from "@/lib/payouts";
import { PAYOUT_HOLD_DAYS, PAYOUT_MIN_PAISE, maskAccountNumber, nextPayoutDate } from "@/lib/bank-details";
import type { Payout } from "@/lib/types";
import { PayoutActions } from "../forms";

const dayFmt = new Intl.DateTimeFormat("en-IN", { weekday: "long", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

export default async function AdminPayouts() {
  await requireAdmin();
  const db = createAdminClient();
  const razorpayx = payoutsEnabled();
  const [due, { data: payouts }, { data: missing }] = await Promise.all([
    duePayouts(),
    db.from("payouts").select("*, profiles!payouts_creator_id_fkey(email)").order("created_at", { ascending: false }).limit(200),
    // Creators owed money who can't be paid yet (no PAN or payout details).
    db.from("creator_balances").select("creator_id, available_paise").gte("available_paise", PAYOUT_MIN_PAISE),
  ]);
  const dueIds = new Set(due.map((d) => d.id));
  const blocked = (missing ?? []).filter((b) => !dueIds.has(b.creator_id as string));
  const rows = (payouts ?? []).map((p) => ({ ...(p as Payout), creator_email: (p as { profiles?: { email: string } | null }).profiles?.email }));
  const dueTotal = due.reduce((s, d) => s + d.available_paise, 0);

  return (
    <>
      <PageTitle sub={`Every Monday, creators are paid their earnings from sales at least ${PAYOUT_HOLD_DAYS} days old, minus fees and refunds, if that's at least ${formatPaise(PAYOUT_MIN_PAISE)}.`}>
        Payouts
      </PageTitle>
      {razorpayx ? (
        <Notice tone="good">RazorpayX is connected: the due list below is paid automatically on {dayFmt.format(nextPayoutDate())} from 10:00.</Notice>
      ) : (
        <Notice tone="warn">
          RazorpayX isn&apos;t connected, so payouts are by hand: send each one from your bank (or upload the CSV as a bulk transfer), then
          mark it paid with the UTR. The creator gets an email.
        </Notice>
      )}
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Due now" value={formatPaise(dueTotal)} sub={`${due.length} creator${due.length === 1 ? "" : "s"}`} />
        <Stat label="Next payout day" value={dayFmt.format(nextPayoutDate())} />
        <Stat label="Owed but missing details" value={blocked.length} sub="No PAN or bank/UPI, or paused" />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-3">
        <h2 className="text-[20px] font-semibold">Due now</h2>
        {due.length > 0 && <a href="/admin/payouts/export" className={buttonClass.secondary}>Download CSV for bulk transfer</a>}
      </div>
      {due.length === 0 ? (
        <EmptyState>Nothing is due right now.</EmptyState>
      ) : (
        <div className={tableClass.wrap}>
          <table className={`${tableClass.table} min-w-[900px]`}>
            <thead>
              <tr>
                <th className={tableClass.th}>Creator and amount</th>
                <th className={tableClass.th}>Pay to</th>
                <th className={tableClass.th}>Pay</th>
              </tr>
            </thead>
            <tbody>
              {due.map((d) => (
                <tr key={d.id}>
                  <td className={`${tableClass.td} align-top`}>
                    <Link href={`/admin/creators/${d.id}`} className="link font-medium">{d.name || d.email}</Link>
                    <p className="text-[13px] text-body">{d.email}</p>
                    <p className="num mt-2 text-[22px] font-semibold">{formatPaise(d.available_paise)}</p>
                    <p className="font-mono text-[12px] text-muted">PAN {d.pan}</p>
                  </td>
                  <td className={`${tableClass.td} align-top text-[14px]`}>
                    {d.payout_account_number ? (
                      <div className="space-y-1">
                        <div className="flex items-center gap-2"><span className="font-medium">{d.payout_account_name}</span><CopyButton value={d.payout_account_name ?? ""} /></div>
                        <div className="flex items-center gap-2"><span>A/c <span className="font-mono">{d.payout_account_number}</span></span><CopyButton value={d.payout_account_number} /></div>
                        <div className="flex items-center gap-2"><span>IFSC <span className="font-mono">{d.payout_ifsc}</span></span><CopyButton value={d.payout_ifsc ?? ""} /></div>
                        <p className="text-[12px] text-muted">{maskAccountNumber(d.payout_account_number)}</p>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2"><span>UPI <span className="font-mono">{d.payout_upi}</span></span><CopyButton value={d.payout_upi ?? ""} /></div>
                    )}
                  </td>
                  <td className={`${tableClass.td} align-top`}>
                    <PayoutActions creatorId={d.id} amount={(d.available_paise / 100).toFixed(2)} razorpayx={razorpayx} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <h2 className="text-[20px] font-semibold">All payouts</h2>
      <PayoutsTable payouts={rows} showCreator />
    </>
  );
}
