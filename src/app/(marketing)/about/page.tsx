import { CtaBand, FeatureCard, PageHero, Section, SectionHead } from "@/components/marketing";
import { site } from "@/lib/site";
import { founderJsonLd } from "@/lib/structured-data";

export const metadata = {
  title: "About",
  description: "Reviewlabs is built by Veyrn Labs, founded by Satyabrata Mohanty, to make selling a digital file as simple as sharing a link.",
  alternates: { canonical: "/about" },
};

export default function About() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: founderJsonLd() }} />
      <PageHero kicker="About" title="We make selling a file as simple as sharing one." sub={site.description} />

      <Section className="pt-4 md:pt-8">
        <div className="grid gap-12 lg:grid-cols-[1fr_1.4fr]">
          <SectionHead kicker="Why we built it" title="The screenshot problem." />
          <div className="prose-body space-y-4 text-[18px] text-body">
            <p>
              A lot of creators still sell ebooks the slow way. Someone asks for a PayPal link in the DMs, pays, and the
              creator emails the PDF by hand, sometimes hours later. It works until you have more than a handful of buyers.
            </p>
            <p>
              {site.name} replaces that with one page per product. The buyer pays your PayPal, the file goes out on its own,
              and the sale lands in a record you can check. A link-in-bio storefront and free lead magnets help you find
              buyers in the first place. We keep the product focused on purpose: pages, delivery, audience and tracking,
              done carefully.
            </p>
            <p>
              {site.name} is built by {site.legalName}, founded by {site.founder}. Anyone can start
              for free, and we read every message that comes in.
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
          <FeatureCard icon="ledger" title="Creators see every sale">Every sale, PayPal fee and refund is a line you can read.</FeatureCard>
          <FeatureCard icon="lock" title="We stay out of your sales">0% platform fee, no selling buyer data, and your money goes straight to your PayPal.</FeatureCard>
        </div>
      </Section>

      <CtaBand title="Sell digital products? Come try it." primary={{ href: "/signup", label: "Get started" }} />
    </>
  );
}
