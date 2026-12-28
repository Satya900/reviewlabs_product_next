import Link from "next/link";
import { CheckList, Faq, PageHero, Section, SectionHead, Steps } from "@/components/marketing";
import { priceLabel } from "@/lib/plans";
import { site } from "@/lib/site";
import { CustomForm } from "./custom-form";
import { pageJsonLd } from "@/lib/structured-data";

export const metadata = {
  title: "Custom plan for high-volume creators",
  description: "Selling at scale? Tell us what you sell and get a custom Reviewlabs plan: setup done for you, migration from other platforms and tailored pricing.",
  alternates: { canonical: "/custom" },
};

// Last real content change; shown under the intro and sent as dateModified.
const UPDATED = "2026-12-28";

export default function CustomPlan() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pageJsonLd({ name: "Custom plan", path: "/custom", description: metadata.description, updated: UPDATED }) }} />
      <PageHero updated={UPDATED}
        kicker="Custom plan"
        title="Selling at scale? Let's set it up together."
        sub="Tell us what you sell and what you need. We'll get back within one working day with a plan and pricing that fits."
      />
      <Section className="pt-4 md:pt-8">
        <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr]">
          <div className="rounded-3xl border border-hairline bg-canvas p-6 shadow-soft sm:p-8">
            <CustomForm />
          </div>
          <aside className="space-y-6">
            <div className="rounded-3xl bg-dark p-8 text-white">
              <p className="text-[18px] font-semibold">What a custom plan can include</p>
              <div className="mt-6">
                <CheckList
                  dark
                  items={[
                    "Lower fees based on your monthly sales",
                    "We set up your pages, files and checkout for you",
                    "Custom features built for your business",
                    "Migration from Instamojo, Cosmofeed or Gumroad",
                    "Priority support on WhatsApp and email",
                  ]}
                />
              </div>
            </div>
            <div className="rounded-3xl border border-hairline p-6 text-[15px] text-body">
              Prefer email? Write to <a href={`mailto:${site.supportEmail}`} className="link">{site.supportEmail}</a>.
            </div>
          </aside>
        </div>
      </Section>

      <Section tone="soft">
        <div className="grid gap-12 lg:grid-cols-2">
          <SectionHead
            kicker="Who it's for"
            title="When Creator and Pro aren't quite enough."
            sub={`Most creators are well served by Creator (${priceLabel("creator", "month")} a month) or Pro (${priceLabel("pro", "month")} a month). A custom plan is for the rest.`}
          />
          <CheckList
            items={[
              "You sell a large catalogue, or many sales a month, and want pricing to match",
              "You'd rather we set up your pages, files and checkout than do it yourself",
              "You're moving a store from another platform and want it done for you",
              "You need something the standard plans don't have yet",
            ]}
          />
        </div>
      </Section>

      <Section>
        <SectionHead center kicker="How it works" title="From first message to live store." />
        <div className="mt-10">
          <Steps
            items={[
              { title: "Tell us what you sell", body: "Fill in the form above: what you sell, roughly how much, and what you need. It takes a couple of minutes." },
              { title: "Get a plan and a price", body: "We reply within one working day with what we'd set up, how long it takes and what it costs. No obligation." },
              { title: "Check it and go live", body: "We set everything up as a draft. You check each page, then switch it live when you're happy." },
            ]}
          />
        </div>
      </Section>

      <Section className="pt-0 md:pt-0">
        <div className="mx-auto max-w-3xl">
          <SectionHead center kicker="Questions" title="Before you ask." />
          <div className="mt-8">
            <Faq
              items={[
                { q: "Is there a minimum size?", a: "No. Tell us what you need, and if Creator or Pro already covers it, we'll say so." },
                { q: "Do buyers pay any differently?", a: "No. Buyers pay in US dollars by debit or credit card, and your earnings are paid to your bank every week, the same as on every plan." },
                { q: "Can I start on a standard plan and switch later?", a: <>Yes. Start with the <Link href="/pricing" className="link">7-day free trial</Link>, and write to us whenever you want to talk about a custom plan.</> },
                { q: "How soon will I hear back?", a: "Within one working day. If we need more detail, we'll ask by email." },
              ]}
            />
          </div>
        </div>
      </Section>
    </>
  );
}
