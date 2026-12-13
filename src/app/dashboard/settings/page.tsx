import { requirePlan } from "@/lib/auth";
import { PageTitle, Panel } from "@/components/ui";
import { PayPalConnect } from "@/components/paypal-connect";
import { ProfileForm } from "./forms";

export default async function SettingsPage({ searchParams }: PageProps<"/dashboard/settings">) {
  const profile = await requirePlan();
  const { paypal } = await searchParams;

  return (
    <>
      <PageTitle>Settings</PageTitle>
      <div className="grid max-w-3xl gap-6">
        <Panel title="Profile">
          <ProfileForm profile={profile} />
        </Panel>
        <Panel title="Get paid with PayPal">
          <p className="mb-5 text-[14px] text-body">
            Buyers pay with PayPal or a card, and the money goes straight to this PayPal account. Refunds are made from your PayPal too. Your pages take orders once it&apos;s connected.
          </p>
          <div id="paypal">
            <PayPalConnect email={profile.paypal_email} connectedAt={profile.paypal_connected_at} status={typeof paypal === "string" ? paypal : undefined} />
          </div>
        </Panel>
      </div>
    </>
  );
}
