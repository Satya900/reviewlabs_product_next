import { getProfile } from "@/lib/auth";
import { csvResponse, rowsToCsv } from "@/lib/csv";
import { duePayouts } from "@/lib/payouts";

// This week's due payouts, for a bank's bulk-transfer upload (columns can be
// rearranged to the bank's template). Amounts in rupees.
export async function GET() {
  const profile = await getProfile();
  if (!profile?.is_admin) return new Response("Forbidden", { status: 403 });
  const due = await duePayouts();
  const csv = rowsToCsv(
    ["Beneficiary name", "Account number", "IFSC", "UPI ID", "Amount (INR)", "PAN", "Email", "Creator ID"],
    due.map((d) => [
      d.payout_account_name ?? d.name ?? "",
      d.payout_account_number ?? "",
      d.payout_ifsc ?? "",
      d.payout_account_number ? "" : (d.payout_upi ?? ""),
      (d.available_paise / 100).toFixed(2),
      d.pan ?? "",
      d.email,
      d.id,
    ]),
  );
  return csvResponse(csv, `payouts-due-${new Date().toISOString().slice(0, 10)}.csv`);
}
