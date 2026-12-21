import Link from "next/link";
import { requireCreator } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatMoney } from "@/lib/money";
import {
  canUpgradeInOneClick,
  creatorFeatures,
  currentTier,
  inUnpaidTrial,
  isNewAccount,
  upgradeQuote,
  GATEWAY_FEE_LABEL,

  planName,
  planProvider,
  platformFeePercent,
  priceLabel,
  proFeatures,
  subscriptionProvider,
  trialDaysLeft,
  yearlySaving,
  type PlanCurrency,
  type Tier,
} from "@/lib/plans";
import { Notice, PageTitle, Panel, tableClass } from "@/components/ui";
import { CheckList } from "@/components/marketing";
import { BillingDetailsForm, CancelButton, PlanPicker, ResidenceForm, UpgradeButton, type PlanCard } from "./billing-client";

const dateFmt = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });

export const metadata = { title: "Plan and billing" };

const card = (tier: Tier, currency: PlanCurrency): PlanCard => ({
  tier,
  prices: { month: priceLabel(tier, "month", currency), year: priceLabel(tier, "year", currency) },
  saving: yearlySaving(tier, currency),
  features: tier === "pro" ? proFeatures : creatorFeatures,
});

const returnNotices: Record<string, { tone: "good" | "warn" | "bad"; text: string }> = {
  subscribed: { tone: "good", text: "You're subscribed. Thanks! Your plan is on." },
  processing: { tone: "warn", text: "PayPal is still confirming your subscription. This page updates within a few minutes." },
  cancelled: { tone: "warn", text: "You left PayPal before subscribing. Nothing was charged." },
  unknown: { tone: "bad", text: "We couldn't match that PayPal subscription to your account. Write to us if you were charged." },
};

// After Cashfree's checkout (creators in India).
const cashfreeNotices: Record<string, { tone: "good" | "warn" | "bad"; text: string }> = {
  subscribed: { tone: "good", text: "You're subscribed. Thanks! Your plan is on, and the ₹1 used to set up AutoPay is refunded." },
  upgraded: { tone: "good", text: "Thanks! You're on Pro now." },
  processing: { tone: "warn", text: "Your bank is still confirming the mandate. This page updates within a few minutes." },
  cancelled: { tone: "warn", text: "The mandate wasn't set up, so nothing was charged. You can try again." },
  unknown: { tone: "bad", text: "We couldn't match that payment to your account. Write to us if you were charged." },
};

export default async function BillingPage({ searchParams }: PageProps<"/dashboard/billing">) {
  const profile = await requireCreator();
  const { paypal, cashfree } = await searchParams;
  const returned = typeof paypal === "string" ? returnNotices[paypal] : typeof cashfree === "string" ? cashfreeNotices[cashfree] : undefined;
  const tier = currentTier(profile);
  const daysLeft = trialDaysLeft(profile);
  const supabase = await createClient();
  const [{ data: payments }, { data: invoices }] = await Promise.all([
    supabase
      .from("subscription_payments")
      .select("id, payment_id, amount_paise, currency, status, created_at, period_end, test")
      .order("created_at", { ascending: false })
      .limit(24),
    supabase.from("invoices").select("id, invoice_number, subscription_payment_id").order("issued_at", { ascending: false }).limit(24),
  ]);
  const invoiceFor = new Map((invoices ?? []).map((i) => [i.subscription_payment_id, i]));
  const periodEnd = profile.plan_current_period_end ? dateFmt.format(new Date(profile.plan_current_period_end)) : null;
  const trialEnd = profile.trial_ends_at ? dateFmt.format(new Date(profile.trial_ends_at)) : null;
  const paid = tier === "creator" || tier === "pro";
  const customFee = platformFeePercent(profile);
  const canUpgrade = tier === "creator" && canUpgradeInOneClick(profile);
  // An existing subscription stays with the provider it was made with.
  const provider = profile.subscription_id && paid ? subscriptionProvider(profile.subscription_id) : planProvider(profile);
  const currency: PlanCurrency = provider === "cashfree" ? "INR" : "USD";
  const interval = profile.plan_interval === "year" ? "year" : "month";
  const quote =
    canUpgrade && profile.plan_current_period_end
      ? upgradeQuote(interval, new Date(profile.plan_current_period_end), undefined, inUnpaidTrial(profile), currency)
      : null;

  return (
    <>
      <PageTitle sub={`${provider === "cashfree" ? "Prices in rupees, GST included, billed through Cashfree" : "Prices in US dollars, billed through PayPal"}. ${customFee ? `Your custom platform fee is ${customFee}% per sale` : "0% platform fee on every sale"}; buyers pay your PayPal, which charges ${GATEWAY_FEE_LABEL}.`}>
        Plan and billing
      </PageTitle>
      {returned && <Notice tone={returned.tone}>{returned.text}</Notice>}
      {!profile.residence_country && !profile.is_admin && (
        <Panel title="Which country do you live in?">
          <p className="mb-4 text-[14px] text-body">It decides how you pay for your plan: in rupees through Cashfree in India, in US dollars through PayPal everywhere else. You can set it once.</p>
          <ResidenceForm />
        </Panel>
      )}

      {profile.is_admin && <Notice>Admin accounts have every feature without a subscription.</Notice>}
      {tier === "trial" && (
        <Notice tone="info">
          <b>Free trial: {daysLeft} day{daysLeft === 1 ? "" : "s"} left</b> (until {trialEnd}). Your trial includes 1 product page and 1 lead magnet with checkout, delivery and your storefront. Choose Creator for unlimited pages, or Pro to add AutoDM, email broadcasts, coupons and more. Billing starts when the trial ends, and your store stays live.
        </Notice>
      )}
      {tier === "none" && isNewAccount(profile) ? (
        <Notice tone="info">
          <b>Choose a plan to get started.</b> Your plan unlocks your dashboard: product pages, lead magnets and your storefront. 0% platform fee on every sale.
        </Notice>
      ) : tier === "none" && !profile.is_admin && (
        <Notice tone="bad">
          <b>Your store is offline.</b> {profile.plan_status === "none" || profile.plan === "free" ? "Your free trial has ended." : "Your plan has ended."} Buyers can&apos;t open your pages, storefront or lead magnets until you choose a plan. Nothing has been deleted: everything comes back the moment you subscribe.
        </Notice>
      )}
      {profile.plan_status === "past_due" && (
        <Notice tone="warn">Your last renewal didn&apos;t go through. {provider === "cashfree" ? "Check your UPI AutoPay or card mandate in your UPI app or bank" : "Update your payment method in your PayPal account (Settings, Payments, Automatic payments)"}, then write to us and we&apos;ll restart billing.</Notice>
      )}
      {profile.plan_status === "cancelling" && periodEnd && (
        <Notice tone="warn">Your plan is cancelled and ends on {periodEnd}. After that your store goes offline until you subscribe again.</Notice>
      )}

      {canUpgrade && quote && periodEnd && (
        <section id="upgrade" className="relative overflow-hidden rounded-3xl bg-dark p-8 text-white">
          <div aria-hidden className="pointer-events-none absolute -right-16 -top-16 size-60 rounded-full bg-primary/40 blur-[90px]" />
          <div className="relative grid gap-6 md:grid-cols-[1fr_auto] md:items-center">
            <div className="space-y-3">
              <span className="inline-flex rounded-full bg-primary px-3 py-1 text-[12px] font-semibold">Upgrade to Pro</span>
              <p className="text-[22px] font-semibold">AutoDM, coupons, the add-on offer, advanced analytics and no badge.</p>
              <p className="max-w-xl text-[15px] text-on-dark-soft">
                {quote.paise ? (
                  <>
                    Pay <b className="text-white">{formatMoney(quote.paise, currency)}</b> now for the {quote.daysLeft} day{quote.daysLeft === 1 ? "" : "s"} left in this period.{" "}
                  </>
                ) : (
                  <>Nothing to pay now: you&apos;re still in your free trial. </>
                )}
                From {periodEnd} you pay {priceLabel("pro", interval, currency)} a {interval} instead of {priceLabel("creator", interval, currency)}. Pro turns on straight away.
              </p>
            </div>
            <UpgradeButton provider={provider} label={quote.paise ? `Upgrade for ${formatMoney(quote.paise, currency)}` : "Upgrade to Pro"} />
          </div>
        </section>
      )}

      {paid && !profile.is_admin ? (
        <Panel title={`${planName(tier)} plan`}>
          <CheckList items={tier === "pro" ? proFeatures : creatorFeatures} />
          <p className="mt-5 text-[14px] text-body">
            {profile.plan_interval === "year" ? "Yearly plan. " : "Monthly plan. "}
            {profile.plan_status === "cancelling" ? `Ends on ${periodEnd}.` : periodEnd ? `Next charge on ${periodEnd}.` : "Active."}
          </p>
          {tier === "creator" && !canUpgrade && (
            <p className="mt-2 text-[14px] text-body">Want AutoDM, coupons, the add-on offer and advanced analytics? <a href={`mailto:satyabrata@veyrnlabs.com?subject=Switch%20to%20Pro`} className="link">Write to us</a> and we&apos;ll move you to Pro.</p>
          )}
        </Panel>
      ) : !profile.is_admin && profile.residence_country ? (
        <PlanPicker plans={[card("creator", currency), card("pro", currency)]} inTrial={tier === "trial"} provider={provider} />
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-hairline bg-canvas p-6">
        <div>
          <p className="text-[17px] font-semibold">Need something bigger?</p>
          <p className="mt-1 text-[14px] text-body">Custom plans for high-volume sellers and businesses: setup help and custom features.</p>
        </div>
        <Link href="/custom" className="inline-flex h-11 items-center rounded-full bg-surface-strong px-5 text-[15px] font-semibold">Talk to us</Link>
      </div>

      {paid && !profile.is_admin && profile.plan_status !== "cancelling" && profile.subscription_id && (
        <Panel title="Cancel">
          <p className="mb-4 text-[14px] text-body">Cancelling stops future renewals. You keep {planName(tier)} until {periodEnd ?? "the end of this period"}; after that your store goes offline until you subscribe again.</p>
          <CancelButton planLabel={planName(tier)} />
        </Panel>
      )}

      {!profile.is_admin && (
        <Panel title="Details for invoices">
          <p className="mb-5 text-[14px] text-body">Every plan payment comes with an invoice by email. These details are printed on invoices issued from now on.</p>
          <BillingDetailsForm initial={{ name: profile.billing_name ?? profile.name ?? "", country: profile.residence_country ?? profile.billing_country ?? "", countryLocked: !!profile.residence_country, gstin: profile.billing_gstin ?? "", stateCode: profile.billing_state_code ?? "", address: profile.billing_address ?? "" }} />
        </Panel>
      )}

      {!!payments?.length && (
        <div className={tableClass.wrap}>
          <table className={tableClass.table}>
            <thead>
              <tr>
                <th className={tableClass.th}>Date</th>
                <th className={tableClass.th}>Amount</th>
                <th className={tableClass.th}>Covers until</th>
                <th className={tableClass.th}>Invoice</th>
                <th className={tableClass.th}>Payment ID</th>
              </tr>
            </thead>
            <tbody>
              {payments.map((p) => {
                const inv = invoiceFor.get(p.id);
                return (
                  <tr key={p.payment_id}>
                    <td className={tableClass.td}>{dateFmt.format(new Date(p.created_at))}</td>
                    <td className={`${tableClass.td} num`}>{formatMoney(p.amount_paise, p.currency)}</td>
                    <td className={tableClass.td}>{p.period_end ? dateFmt.format(new Date(p.period_end)) : "-"}</td>
                    <td className={tableClass.td}>{inv ? <Link href={`/invoices/${inv.id}`} className="link num">{inv.invoice_number}</Link> : <span className="text-muted">{p.test ? "Test payment, no invoice" : "Being prepared"}</span>}</td>
                    <td className={`${tableClass.td} num text-[12px] text-muted`}>{p.payment_id}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
