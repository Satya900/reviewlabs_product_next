import { CtaBand, FeatureCard, PageHero, Section, SectionHead } from "@/components/marketing";
import { priceLabel } from "@/lib/plans";
import { site } from "@/lib/site";
import { founderJsonLd, pageJsonLd } from "@/lib/structured-data";

export const metadata = {
  title: "About Reviewlabs and Veyrn Labs",
  description: "Reviewlabs is built by Veyrn Labs, founded by Satyabrata Mohanty, to make selling a digital file as simple as sharing a link.",
  alternates: { canonical: "/about" },
};

// Last real content change; shown under the intro and sent as dateModified.
const UPDATED = "2026-12-28";

export default function About() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pageJsonLd({ name: "About", path: "/about", description: metadata.description, updated: UPDATED }) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: founderJsonLd() }} />
      <PageHero updated={UPDATED} kicker="About" title="We make selling a file as simple as sharing one." sub={site.entityLine} />

      <Section className="pt-4 md:pt-8">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <SectionHead kicker="Why we built it" title="The screenshot problem." />
          <div className="prose-body space-y-4 text-[18px] text-body">
            <p>
              A lot of creators still sell ebooks the slow way. A buyer asks for a payment link in the DMs, sends a
              screenshot of the payment, and the creator emails the PDF by hand, sometimes hours later. It works until you
              have more than a handful of buyers.
            </p>
            <p>
              The tools that fix this ask a lot in return. Gumroad has no monthly fee, but it keeps 10% + $0.50 of every
              direct sale, and 30% when a new buyer finds you through its Discover marketplace. Superprofile takes no cut of
              sales, but its paid plans are $29 and $99 a month. Either way, a creator who is just starting out, or selling
              a lot, hands a real share of their income to the platform.
            </p>
            <p>
              We built {site.name} to cost less than that on both counts. Creator is {priceLabel("creator", "month")} a month,
              there&apos;s 0% platform fee on every sale, and your earnings are paid to your bank every week.
              Each product gets its own page, the file goes out on its own the moment the payment clears, and every sale
              lands in a record you can check. A link-in-bio storefront and free lead magnets help you find buyers in the
              first place.
            </p>
            <p className="text-[14px] text-muted">
              Competitor prices as listed on{" "}
              <a href="https://gumroad.com/pricing" className="link" rel="noopener" target="_blank">gumroad.com/pricing</a> and{" "}
              <a href="https://superprofile.bio/pricing" className="link" rel="noopener" target="_blank">superprofile.bio/pricing</a>{" "}
              in December 2026. On {site.name}, the payment gateway&apos;s charge on each sale is passed on at cost.
            </p>
          </div>
        </div>
      </Section>

      <Section className="pt-0 md:pt-0">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <SectionHead kicker="Who builds it" title={site.founder} />
          <div className="prose-body space-y-4 text-[18px] text-body">
            <p>
              {site.name} is made by {site.legalName}, a small software studio in {site.city}. {site.founder} founded it in
              2026 and leads the work on {site.name}.
            </p>
            <p>
              Before {site.legalName}, he worked as a software engineering intern at IndianAppGuy Tech, wrote technical
              documentation for the Python Software Foundation, and wrote and edited articles for GeeksforGeeks.
            </p>
            <p>
              Questions, ideas or problems go straight to him at{" "}
              <a href={`mailto:${site.supportEmail}`} className="link">{site.supportEmail}</a>, or on{" "}
              <a href={site.founderLinkedIn} className="link" rel="me noopener" target="_blank">LinkedIn</a>.
            </p>
          </div>
        </div>
      </Section>

      <Section tone="soft">
        <SectionHead center kicker="What we care about" title="Three promises." />
        <div className="mt-12 grid gap-6 md:grid-cols-3">
          <FeatureCard icon="bolt" title="Buyers get what they paid for">Within seconds, every time, with access that does not run out.</FeatureCard>
          <FeatureCard icon="ledger" title="Creators see every sale">Every sale, gateway charge, refund and payout is a line you can read.</FeatureCard>
          <FeatureCard icon="lock" title="We stay out of your sales">0% platform fee, no selling buyer data, and your earnings paid out every week.</FeatureCard>
        </div>
      </Section>

      <CtaBand title="Sell digital products? Come try it." primary={{ href: "/signup", label: "Get started" }} />
    </>
  );
}
