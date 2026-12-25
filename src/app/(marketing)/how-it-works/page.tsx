import Link from "next/link";
import { CheckList, CtaBand, FeatureCard, PageHero, Section, SectionHead, Steps } from "@/components/marketing";

export const metadata = {
  title: "How it works",
  description: "Make a payment page, share the link, get paid: how Reviewlabs takes you from a file on your laptop to a sale delivered automatically.",
  alternates: { canonical: "/how-it-works" },
};

export default function HowItWorks() {
  return (
    <>
      <PageHero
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
              { title: "Make your page", body: <>Add a title, price, description, cover and the file. Add testimonials and an FAQ if you like. Turn it live when it looks right. Already on Superprofile? <Link href="/import" className="link">Import your page</Link> instead.</> },
              { title: "Share and get paid", body: "Post the page link, or your storefront link with all your products. Orders and earnings update on their own, and every Monday your earnings are paid to your bank." },
            ]}
          />
        </div>
      </Section>

      <Section tone="soft">
        <SectionHead kicker="For your buyer" title="Paying takes under a minute." />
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

      <CtaBand title="Want to sell your first file this week?" primary={{ href: "/signup", label: "Get started" }} secondary={{ href: "/features", label: "See all features" }} />
    </>
  );
}
