import { requirePlan } from "@/lib/auth";
import { PageTitle, Panel } from "@/components/ui";
import { PayPalConnect } from "@/components/paypal-connect";
import { BankAccountSettings, ProfileForm } from "./forms";

export default async function SettingsPage({ searchParams }: PageProps<"/dashboard/settings">) {
  const profile = await requirePlan();
  const { paypal } = await searchParams;
  const usd = profile.store_currency === "USD";

  return (
    <>
      <PageTitle>Settings</PageTitle>
      <div className="grid max-w-3xl gap-6">
        <Panel title="Profile">
          <ProfileForm profile={profile} />
        </Panel>
        {usd ? (
          <Panel title="Get paid with PayPal">
            <p className="mb-5 text-[14px] text-body">
              Buyers pay with PayPal or a card, and the money goes straight to this PayPal account. Refunds are made from your PayPal too. Your pages take orders once it&apos;s connected.
            </p>
            <div id="paypal">
              <PayPalConnect email={profile.paypal_email} connectedAt={profile.paypal_connected_at} status={typeof paypal === "string" ? paypal : undefined} />
            </div>
          </Panel>
        ) : (
          <Panel title="Bank account for payouts">
            <p className="mb-5 text-[14px] text-body">
              When you request a payout from Earnings, we send it to this account. You need to add it, with a cancelled cheque, before you can request a payout.
            </p>
            <BankAccountSettings profile={profile} />
          </Panel>
        )}
      </div>
    </>
  );
}
