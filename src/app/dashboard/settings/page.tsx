import { requirePlan } from "@/lib/auth";
import { PageTitle, Panel } from "@/components/ui";
import { PayoutDetailsForm } from "@/components/payout-details-form";
import { ProfileForm } from "./forms";

export default async function SettingsPage() {
  const profile = await requirePlan();

  return (
    <>
      <PageTitle>Settings</PageTitle>
      <div className="grid max-w-3xl gap-6">
        <Panel title="Profile">
          <ProfileForm profile={profile} />
        </Panel>
        <Panel title="Payouts">
          <p className="mb-5 text-[14px] text-body">
            Buyers pay through Razorpay. Every Monday we send your earnings from sales at least 7 days old to this account, once they add up to ₹500 or more.
          </p>
          <div id="payouts">
            <PayoutDetailsForm
              initial={{
                pan: profile.pan ?? "",
                accountName: profile.payout_account_name ?? "",
                accountNumber: profile.payout_account_number ?? "",
                ifsc: profile.payout_ifsc ?? "",
                bankName: profile.payout_bank_name,
                upi: profile.payout_upi ?? "",
              }}
            />
          </div>
        </Panel>
      </div>
    </>
  );
}
