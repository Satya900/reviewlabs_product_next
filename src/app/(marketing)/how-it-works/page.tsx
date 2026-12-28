import { CheckList, CtaBand, Faq, FeatureCard, PageHero, Section, SectionHead, Steps } from "@/components/marketing";
import { pageJsonLd } from "@/lib/structured-data";

export const metadata = {
  title: "How selling a digital product works",
  description: "Make a payment page, share the link, get paid: how Reviewlabs takes you from a file on your laptop to a sale delivered automatically.",
  alternates: { canonical: "/how-it-works" },
};

// Last real content change; shown under the intro and sent as dateModified.
const UPDATED = "2026-12-28";

export default function HowItWorks() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: pageJsonLd({ name: "How it works", path: "/how-it-works", description: metadata.description, updated: UPDATED }) }} />
      <PageHero updated={UPDATED}
        kicker="How it works"
        title="From a file on your laptop to money in your account."
        sub="Here is exactly what happens for you, for your buyer, and behind the page."
      />

      <Section className="pt-4 md:pt-8">
        <SectionHead kicker="For you" title="Set up once." />
        <div className="mt-10">
          <Steps
            items={[
              { title: "Create your account", body: "Sign up with your email and a password and you're straight in. It's free. Verify your email with one click before you publish." },
              { title: "Make your page", body: <>Add a title, price, description, cover and the file. Add testimonials and an FAQ if you like. Turn it live when it looks right.</> },
              { title: "Share and get paid", body: "Post the page link, or your storefront link with all your products. Orders and earnings update on their own, and every Monday your earnings are paid to your bank." },
            ]}
          />
        </div>
      </Section>

      <Section tone="soft">
        <SectionHead kicker="For your buyer" title="How does a buyer pay and get the file?" sub="In under a minute, in four steps." />
        <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          <FeatureCard icon="page" title="1. Open your link">They see your product, price and what&apos;s included.</FeatureCard>
          <FeatureCard icon="upi" title="2. Pay">Name and email, then any debit or credit card, in US dollars.</FeatureCard>
          <FeatureCard icon="bolt" title="3. Download">The download button appears straight away, and a receipt arrives by email.</FeatureCard>
          <FeatureCard icon="infinity" title="4. Come back anytime">Their link keeps working. Lost it? They get it again by email.</FeatureCard>
        </div>
      </Section>

      <Section tone="dark">
        <div className="grid items-center gap-12 lg:grid-cols-2">
          <SectionHead dark kicker="Behind the page" title="Built so nothing falls through." sub="Payments go wrong in small ways: a tab closes, a network drops, a card needs a second try. This is how we handle those." />
          <CheckList
            dark
            items={[
              "An order only counts as paid after the payment gateway confirms it to our server",
              "If the buyer closes the tab mid-payment, they still get their file once the money arrives",
              "A background check asks the payment gateway about orders and refunds we haven't heard back on",
              "Receipts are sent once, even when updates arrive twice",
              "Every sale, gateway charge, refund and payout is recorded, line by line",
            ]}
          />
        </div>
      </Section>

      <Section>
        <SectionHead kicker="Grow while you sell" title="Two links that work for you." />
        <div className="mt-10 grid gap-6 md:grid-cols-2">
          <FeatureCard icon="store" title="Your storefront">reviewlabs.space/@yourname collects every product and free download on one page. Put it in your bio and forget about changing links.</FeatureCard>
          <FeatureCard icon="magnet" title="Your lead magnets">Offer a free file for an email. Visitors get it instantly, you get a lead, and the thank-you screen can point them to a paid product.</FeatureCard>
        </div>
      </Section>

      <Section tone="soft">
        <div className="mx-auto max-w-3xl">
          <SectionHead center kicker="Questions" title="How it works, in plain answers." />
          <div className="mt-8">
            <Faq
              items={[
                { q: "What do I need to start selling on Reviewlabs?", a: "An email address and the file you want to sell. Create an account, verify your email, make a payment page with a title, price and file, and set it live. You don't need a website, a company or any technical setup, and you can add your bank account later." },
                { q: "What happens after a buyer pays?", a: "The payment gateway confirms the payment to our server, the download button appears on the buyer's thank-you page within seconds, and a receipt with the download link goes to their email. The sale is added to your dashboard and your earnings straight away." },
                { q: "How does the money reach my bank?", a: "Buyers pay us by card in US dollars, and each sale is added to your earnings after the gateway charge. Every Monday we pay out sales that are at least 7 days old, minus any refunds, to the bank account in your Settings, settled in your local currency as the applicable rules and regulations require." },
                { q: "What if a payment fails or the buyer closes the tab?", a: "Nothing is lost. A sale only counts once the gateway confirms it, and a background check asks the gateway about any order we haven't heard back on. If the money arrived, the buyer still gets their file by email, even if they closed the page." },
              ]}
            />
          </div>
        </div>
      </Section>

      <CtaBand title="Want to sell your first file this week?" primary={{ href: "/signup", label: "Get started" }} secondary={{ href: "/features", label: "See all features" }} />
    </>
  );
}
