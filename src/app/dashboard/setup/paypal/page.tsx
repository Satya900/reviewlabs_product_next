import Link from "next/link";
import { redirect } from "next/navigation";
import { requirePlan } from "@/lib/auth";
import { PageTitle, Panel } from "@/components/ui";
import { PayPalConnect } from "@/components/paypal-connect";

export const metadata = { title: "Connect PayPal" };

// Step 2 of signup for USD stores: the PayPal account buyers pay. Can be skipped.
export default async function PayPalSetupPage({ searchParams }: PageProps<"/dashboard/setup/paypal">) {
  const profile = await requirePlan();
  const { paypal } = await searchParams;
  if (profile.store_currency !== "USD") redirect("/dashboard/setup/payouts?welcome=1");
  if (profile.paypal_connected_at && paypal !== "connected") redirect("/dashboard?welcome=1");
  return (
    <>
      <PageTitle sub="Buyers pay you through PayPal, with their PayPal account or a card. The money goes straight to your PayPal account; Reviewlabs takes no cut.">
        Connect PayPal
      </PageTitle>
      <Panel title="Your PayPal account" className="max-w-2xl">
        <PayPalConnect email={profile.paypal_email} connectedAt={profile.paypal_connected_at} status={typeof paypal === "string" ? paypal : undefined} from="setup" />
        <p className="mt-5 text-[14px] text-body">
          {profile.paypal_connected_at ? (
            <Link href="/dashboard?welcome=1" className="link">Continue to your dashboard</Link>
          ) : (
            <>No PayPal account? <a href="https://www.paypal.com/bizsignup/" target="_blank" rel="noreferrer" className="link">Open a free PayPal Business account</a>, then come back. Or <Link href="/dashboard?welcome=1" className="link">do this later</Link>.</>
          )}
        </p>
      </Panel>
    </>
  );
}
