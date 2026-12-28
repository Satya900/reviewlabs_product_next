import Link from "next/link";
import { CheckList, CtaBand, Faq, Icon, PageHero, Section, SectionHead } from "@/components/marketing";
import { buttonClass, cx } from "@/components/ui";
import { creatorFeatures, planMatrix, priceLabel, proFeatures, yearlySaving, type PlanCell, type Tier } from "@/lib/plans";
import { pageJsonLd, softwareJsonLd } from "@/lib/structured-data";

export const metadata = {
  title: `Pricing: plans from ${priceLabel("creator", "month")} a month, 0% platform fee`,
  description: `Reviewlabs plans: Creator ${priceLabel("creator", "month")}/month and Pro ${priceLabel("pro", "month")}/month. 7-day free trial, 0% platform fee, weekly payouts.`,
  alternates: { canonical: "/pricing" },
};

// Last real content change; shown under the intro and sent as dateModified.
const UPDATED = "2026-12-26";

function Cell({ value }: { value: PlanCell }) {
  if (value === true) return <Icon name="check" className="mx-auto size-5 text-up" />;
  if (value === false) return <span className="text-muted-soft" aria-label="Not included">–</span>;
  // "$290/year" may break after the slash in a phone-width column.
  return <span className="text-[13px] font-medium sm:text-[14px]">{value.replace("/", "/\u200b")}</span>;
}

function Prices({ tier, dark }: { tier: Tier; dark?: boolean }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-3">
      <div className={cx("rounded-2xl p-4", dark ? "bg-dark-elevated" : "bg-surface-soft")}>
        <p className={cx("text-[13px]", dark ? "text-on-dark-soft" : "text-body")}>Monthly</p>
        <p className="display mt-1 text-[32px]">{priceLabel(tier, "month")}</p>
        <p className={cx("text-[12px]", dark ? "text-on-dark-soft" : "text-muted")}>per month, in US dollars</p>
      </div>
      <div className={cx("rounded-2xl p-4 ring-1", dark ? "bg-dark-elevated ring-primary/60" : "bg-surface-soft ring-primary/30")}>
        <p className={cx("flex items-center justify-between text-[13px]", dark ? "text-on-dark-soft" : "text-body")}>
          Yearly
        </p>
        <p className="display mt-1 text-[32px]">{priceLabel(tier, "year")}</p>
        <p className={cx("text-[12px]", dark ? "text-on-dark-soft" : "text-muted")}>2 months free</p>
        <p className="mt-2"><span className="inline-block whitespace-nowrap rounded-full bg-up/20 px-2 py-0.5 text-[12px] font-semibold text-up">Save {yearlySaving(tier)}</span></p>
      </div>
    </div>
  );
}

export default function Pricing() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pageJsonLd({ name: "Pricing", path: "/pricing", description: metadata.description, updated: UPDATED }) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: softwareJsonLd() }} />
      <PageHero updated={UPDATED}
        kicker="Pricing"
        title={`Plans from ${priceLabel("creator", "month")} a month. 0% platform fee.`}
        sub="Two simple plans in US dollars, and we never take a cut of your sales. Buyers pay by card; the payment gateway's charge is passed on at cost."
      >
        {/* On a phone the plan cards start below the fold, so the trial button comes up here. */}
        <div className="flex flex-wrap gap-3 pt-1 lg:hidden">
          <Link href="/signup" className={cx(buttonClass.primary, "h-12 px-6")}>Start 7-day free trial</Link>
        </div>
      </PageHero>

      <Section className="pt-4 md:pt-8">
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Creator */}
          <div className="flex flex-col rounded-3xl border border-hairline p-8">
            <p className="text-[18px] font-semibold">Creator</p>
            <p className="mt-1 text-[15px] text-body">Everything you need to sell digital products.</p>
            <Prices tier="creator" />
            <p className="mt-4 text-[15px] text-body"><b className="text-ink">0%</b> platform fee on every sale</p>
            <Link href="/signup" className={cx(buttonClass.secondary, "mt-6 h-12 w-full")}>Start 7-day free trial</Link>
            <div className="mt-8"><CheckList items={creatorFeatures} /></div>
          </div>

          {/* Pro */}
          <div className="relative flex flex-col overflow-hidden rounded-3xl bg-dark p-8 text-white">
            <div aria-hidden className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full bg-primary/40 blur-[100px]" />
            <div className="relative flex flex-1 flex-col">
              <div className="flex items-center gap-3">
                <p className="text-[18px] font-semibold">Pro</p>
                <span className="rounded-full bg-primary px-3 py-1 text-[12px] font-semibold">Grow faster</span>
              </div>
              <p className="mt-1 text-[15px] text-on-dark-soft">AutoDM, email broadcasts, coupons, order bumps and analytics that show what sells.</p>
              <Prices tier="pro" dark />
              <p className="mt-4 text-[15px] text-on-dark-soft"><b className="text-white">0%</b> platform fee on every sale</p>
              <Link href="/signup" className={cx(buttonClass.primary, "mt-6 h-12 w-full")}>Start 7-day free trial</Link>
              <div className="mt-8"><CheckList dark items={proFeatures} /></div>
            </div>
          </div>

          {/* Custom */}
          <div className="flex flex-col rounded-3xl border border-hairline bg-surface-soft p-8">
            <p className="text-[18px] font-semibold">Custom</p>
            <p className="mt-2 flex items-baseline gap-2">
              <span className="display text-[44px]">Let&apos;s talk</span>
            </p>
            <p className="text-[15px] text-body">For high-volume sellers, coaches and businesses.</p>
            <Link href="/custom" className={cx(buttonClass.dark, "mt-8 h-12 w-full bg-ink")}>Tell us your requirements</Link>
            <div className="mt-8">
              <CheckList
                items={[
                  "Help setting up your pages and files",
                  "Moving your products from another platform",
                  "Custom features for your business",
                  "Priority support on WhatsApp and email",
                ]}
              />
            </div>
          </div>
        </div>
      </Section>

      <Section>
        <SectionHead center kicker="Compare plans" title="Everything in each plan." sub="Creator has everything you need to sell. Pro adds the tools that grow sales." />
        <div className="mx-auto mt-10 max-w-4xl overflow-x-auto rounded-3xl border border-hairline bg-canvas">
          <table className="w-full text-left text-[14px] sm:text-[15px]">
            <thead>
              <tr className="border-b border-hairline">
                <th className="px-4 py-4 font-semibold sm:px-5">Feature</th>
                <th className="w-[84px] px-2 py-4 text-center font-semibold sm:w-40 sm:px-4">Creator</th>
                <th className="w-[84px] bg-primary-soft px-2 py-4 text-center font-semibold text-primary sm:w-40 sm:px-4">Pro</th>
              </tr>
            </thead>
            {planMatrix.map((g) => (
              <tbody key={g.group}>
                <tr>
                  <th colSpan={3} className="bg-surface-soft px-4 py-2.5 sm:px-5 text-[12px] font-semibold uppercase tracking-wider text-muted">{g.group}</th>
                </tr>
                {g.rows.map((r) => (
                  <tr key={r.feature} className="border-b border-hairline-soft last:border-0">
                    <td className="px-4 py-3.5 text-body [overflow-wrap:anywhere] sm:px-5">{r.feature}</td>
                    <td className="px-2 py-3.5 text-center sm:px-4"><Cell value={r.creator} /></td>
                    <td className="bg-primary-soft/40 px-2 py-3.5 text-center sm:px-4"><Cell value={r.pro} /></td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Section>

      <Section tone="soft">
        <SectionHead
          kicker="Getting paid"
          title="From the buyer's card to your bank."
          sub="We take 0% of your sales. Your plan is billed separately and never taken from your earnings."
        />
        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            ["Buyer pays", "In US dollars, with any debit or credit card, on your product page. The file goes out at once."],
            ["Added to your earnings", "The sale, minus the payment gateway's charge, shows in your dashboard straight away."],
            ["Paid to your bank", "Every Monday, for sales at least 7 days old, settled in your local currency."],
          ].map(([title, body], i) => (
            <div key={title} className="rounded-3xl border border-hairline bg-canvas p-6">
              <span className="num flex size-9 items-center justify-center rounded-full bg-primary text-[14px] font-semibold text-white">{i + 1}</span>
              <p className="mt-4 text-[17px] font-semibold">{title}</p>
              <p className="mt-1 text-[15px] text-body">{body}</p>
            </div>
          ))}
        </div>
        <p className="mt-4 text-[13px] text-muted">The gateway&apos;s charge depends on the buyer&apos;s card; you see it on each sale in your dashboard. Payouts are settled as the applicable rules and regulations require.</p>
      </Section>

      <Section>
        <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
          <SectionHead kicker="Questions" title="Pricing, answered." />
          <Faq
            items={[
              { q: "Is there a free trial?", a: "Yes, 7 days, no card needed. Make one product page and one lead magnet and start selling with card checkout and instant delivery. Choose Creator or Pro any time for unlimited pages and Pro tools; if you choose during the trial, billing starts when it ends." },
              { q: "Do you take a cut of my sales?", a: "No. The platform fee is 0% on both plans. The only charge on a sale is the payment gateway's, passed on at cost and shown on each sale." },
              { q: "What's the difference between Creator and Pro?", a: "Creator has everything you need to sell: unlimited products and lead magnets, your storefront, checkout, instant delivery, a sales dashboard and order exports. Pro adds the tools that grow sales: AutoDM (comment a keyword, get the link by DM), coupons, an add-on offer at checkout, advanced analytics with conversion and traffic sources, and no \"Made with Reviewlabs\" badge." },
              { q: "What currency are plans in?", a: `US dollars: ${priceLabel("creator", "month")} a month or ${priceLabel("creator", "year")} a year for Creator, and ${priceLabel("pro", "month")} a month or ${priceLabel("pro", "year")} a year for Pro, for every creator wherever they live. You pay by card through Razorpay, prices include any tax we must charge, and you get a tax invoice for every payment.` },
              { q: "Monthly or yearly?", a: `Yearly costs the same as 10 months, so you get 2 months free: ${yearlySaving("creator")} saved on Creator and ${yearlySaving("pro")} on Pro. Both renew automatically and can be cancelled from Plan and billing.` },
              { q: "When do I get paid?", a: "Every Monday. Sales that are at least 7 days old, minus the gateway charge and any refunds, are paid to the bank account you add in Settings. Small balances roll over to the next week. Payouts are settled in your local currency, as the applicable rules and regulations require, and you get an email with the bank reference." },
              { q: "What happens if I cancel?", a: "You keep your plan until the end of the period you paid for. After that your store goes offline until you subscribe again. Nothing is deleted." },
              { q: "Who handles refunds?", a: "Write to us and we refund the buyer's card. The refund comes off your earnings, and the buyer's download links stop working automatically." },
              { q: "Can I switch between Creator and Pro?", a: "Upgrade to Pro any time from Plan and billing, in one click. You pay only the difference for the days left in your current period, Pro turns on straight away, and your billing date stays the same. To move from Pro to Creator, write to us." },
              { q: "Do you offer custom pricing?", a: "Yes. If you sell at high volume or need help setting up, tell us your requirements on the Custom plan page and we'll get back to you." },
            ]}
          />
        </div>
      </Section>

      <CtaBand title="Put your first product online today." sub="0% platform fee. Cancel any time." primary={{ href: "/signup", label: "Start 7-day free trial" }} secondary={{ href: "/custom", label: "Custom plan" }} />
    </>
  );
}
