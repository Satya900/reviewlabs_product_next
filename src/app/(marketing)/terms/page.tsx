import Link from "next/link";
import { Clause, LegalPage } from "@/components/legal-page";
import { formatMoney } from "@/lib/money";
import { site } from "@/lib/site";

export const metadata = {
  title: "Terms of use",
  description: "The terms for using Reviewlabs as a creator or a buyer: accounts, plans and billing, what you may sell, payments, delivery and liability.",
  alternates: { canonical: "/terms" },
};

export default function Terms() {
  return (
    <LegalPage
      title="Terms of use"

      intro={<>These terms cover anyone who visits {site.name}, buys a product through a payment page, or sells as a creator. By using the site you agree to them.</>}
    >
      <Clause n={1} title="Who we are">
        <p>
          {site.name} is a product of {site.legalName}, {site.entity}, registered for GST in India. In these terms, &quot;we&quot; and &quot;us&quot; mean {site.legalName}. We provide software that lets independent creators sell
          digital products, such as ebooks and templates, through payment pages, and grow an audience with a link-in-bio storefront and
          lead magnets.
        </p>
      </Clause>
      <Clause n={2} title="Buying a product">
        <p>
          Each product is created and owned by the creator named on its page. The creator is responsible for what the
          product contains and is the seller. You pay in US dollars by debit or credit card through Razorpay, and we collect
          the payment on the creator&apos;s behalf. We run the page, deliver the file to you, handle refunds and help with
          payment and delivery problems.
        </p>
        <p>
          When you buy, you get a personal licence to download and use the files. You may not resell, share publicly or
          redistribute them unless the creator says otherwise on the page.
        </p>
        <p>
          Refunds follow our <Link href="/refund-policy">refund policy</Link>. Delivery follows our{" "}
          <Link href="/delivery-policy">delivery policy</Link>.
        </p>
      </Clause>
      <Clause n={3} title="Creator accounts">
        <ul>
          <li>Anyone can create an account after verifying their email. You must be at least 18 and able to enter a contract where you live.</li>
          <li>You must own, or have permission to sell, everything you upload.</li>
          <li>Product titles, descriptions and prices must be accurate. Do not promise results you cannot back up.</li>
          <li>Keep your login email secure. You are responsible for activity on your account.</li>
        </ul>
      </Clause>
      <Clause n={4} title="Plans, fees and getting paid">
        <ul>
          <li>Plans: Creator ({formatMoney(site.creatorMonthlyCents, "USD")} per month or {formatMoney(site.creatorYearlyCents, "USD")} per year), Pro, which adds Instagram AutoDM, email broadcasts and other growth tools ({formatMoney(site.proMonthlyCents, "USD")} per month or {formatMoney(site.proYearlyCents, "USD")} per year), and custom plans agreed with us in writing. Plans are priced in US dollars and billed as a recurring payment you can cancel any time. Where local rules require it, you are billed in your local currency at the price shown at checkout, including any tax we must charge; otherwise any local tax you owe on it is yours to account for.</li>
          <li>There is no free plan. New accounts get a 7-day free trial with one product page and one lead magnet, without Pro features; no card is needed. If you subscribe during the trial, the first payment is taken when the trial ends; otherwise it is taken when you subscribe.</li>
          <li>Without an active plan, your store is offline: buyers cannot open your product pages, storefront or lead magnets, and no new orders can be placed. Your content is kept and comes back online when you subscribe. Buyers who already paid keep access to what they bought.</li>
          <li>Buyers pay us, by card through Razorpay, and we collect each payment on your behalf. We take no platform fee on sales unless you agreed a custom plan with us in writing. The payment gateway&apos;s charge on each sale is passed on to you at cost and shown on the sale.</li>
          <li>Your earnings are each sale minus the gateway charge, refunds and chargebacks. We pay them out every week to the bank account or UPI ID you add, for sales at least 7 days old, once your payable balance reaches our minimum payout; smaller balances roll over. Payouts are settled in your local currency, and we may deduct or withhold tax, ask for your tax details, or hold a payout where the applicable rules and regulations require it.</li>
          <li>You are the seller to your buyers. We issue refunds on your behalf when our <Link href="/refund-policy">refund policy</Link> applies, and handle chargebacks with the payment gateway; refunds and chargebacks come off your earnings, and if your balance can&apos;t cover them, from your next payouts. When a refund or reversal is recorded, the buyer&apos;s download links stop working.</li>
          <li>We may pause payouts while we check an account, for example after many refunds or complaints, or if the payout details look wrong.</li>
          <li>Accounts that bought lifetime access before 4 November 2026 keep Creator features for as long as {site.name} operates and the account is in good standing, with no renewal charges.</li>
          <li>You may add your own support email, refund policy and terms to your product pages. They apply between you and your buyers, alongside these terms.</li>
          <li>You are responsible for keeping your payout details correct and for any tax due on your sales and income.</li>
        </ul>
      </Clause>
      <Clause n={5} title="Storefronts and lead magnets">
        <ul>
          <li>Your storefront handle, photo, bio and social links are public. Do not use a handle or photo that impersonates another person or brand.</li>
          <li>Lead magnets let you collect names, email addresses, phone numbers and answers from visitors. Visitors agree to receive updates from you. Use their details only for that, keep them secure, and stop contacting anyone who asks you to.</li>
          <li>You are responsible for following the data protection law that applies to you and your visitors (for example India&apos;s Digital Personal Data Protection Act, 2023, or the EU&apos;s GDPR) when you use the leads you collect.</li>
          <li>Email broadcasts (Pro) go only to buyers who opted in at checkout and to lead magnet sign-ups. Send only messages about you and your products: no spam, no misleading subjects, nothing illegal. We may pause broadcasts for an account that gets many complaints or bounces.</li>
          <li>Free files offered through lead magnets follow the same content rules as paid products.</li>
        </ul>
      </Clause>
      <Clause n={6} title="Content you may not sell">
        <p>
          No pirated or copied material, adult content, content that promotes violence or hate, fake documents, malware,
          get-rich-quick or gambling schemes, or anything illegal in India or where you sell. We may remove a page or close
          an account that breaks this rule, and ask the creator to refund affected buyers.
        </p>
      </Clause>
      <Clause n={7} title="Our liability">
        <p>
          We work to keep the service running and your data safe, but we provide it as is. To the extent the law allows,
          our total liability for any claim is limited to the amount you paid us in the three months before the claim.
          We are not liable for the content of creators&apos; products.
        </p>
      </Clause>
      <Clause n={8} title="Ending your account">
        <p>
          Creators can close their account at any time by writing to us. We pay out the remaining balance, less any
          refunds still possible within our refund window, once those sales are old enough. Buyers keep access to files they
          have already bought.
        </p>
      </Clause>
      <Clause n={9} title="Changes and governing law">
        <p>
          We may update these terms and will change the date at the top when we do. These terms are governed by the laws
          of India.
        </p>
      </Clause>
      <Clause n={10} title="Contact">
        <p>
          Questions about these terms: <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>.
        </p>
      </Clause>
    </LegalPage>
  );
}
