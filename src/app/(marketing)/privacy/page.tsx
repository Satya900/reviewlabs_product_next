import { Clause, LegalPage } from "@/components/legal-page";
import { site } from "@/lib/site";

export const metadata = {
  title: "Privacy policy",
  description: "What personal data Reviewlabs collects from creators and buyers, why we collect it, who processes it, and how to access or delete it.",
  alternates: { canonical: "/privacy" },
};

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy policy"

      intro={<>This policy explains what personal data {site.legalName} collects through {site.name}, why, and what you can do about it. We follow the Digital Personal Data Protection Act, 2023 and the IT Act, 2000.</>}
    >
      <Clause n={1} title="What we collect from buyers">
        <ul>
          <li>Name, email address and phone number you enter at checkout.</li>
          <li>Answers to any extra questions the creator added to the page.</li>
          <li>Order details: product, amount, time, and the payment ID Razorpay gives us, with the card network and whether the card was issued abroad.</li>
          <li>Technical data: IP address, browser type and the page you came from, used for fraud checks and the creator&apos;s sales analytics.</li>
        </ul>
        <p>We never see or store your card number or CVV. Razorpay handles those.</p>
        <p>If you tick &quot;Send me updates and offers&quot; at checkout, the creator can email you about their products through Reviewlabs. It is unticked unless you tick it, and every email has an unsubscribe link.</p>
        <p>Your details are saved when you start checkout, before you pay. If you don&apos;t finish the purchase or the payment fails, the creator can see your details and may contact you about that order.</p>
      </Clause>
      <Clause n={2} title="What we collect from lead magnet visitors">
        <ul>
          <li>Your name and email address, and your phone number and answers if the creator asks for them.</li>
          <li>If the creator turned on email verification, a one-time code that we store only as a hash. It stops working after 10 minutes and is deleted once used.</li>
          <li>The same technical data as buyers.</li>
        </ul>
        <p>The creator receives these details because you asked for their free resource and agreed to receive updates from them. Their emails are sent through Reviewlabs and each has an unsubscribe link; when you unsubscribe, we stop that creator&apos;s emails to you.</p>
      </Clause>
      <Clause n={3} title="What we collect from creators">
        <p>Your email address, display name, the bank account or UPI ID you add for payouts, your tax identification number where tax rules require it for payouts, a record of each payout we send you, and the details you give us for your invoices (name, country, address, and in India your state and GSTIN if you have one).</p>
        <p>We keep the tax invoices we issue you for your plan for as long as GST law requires, currently 72 months from the due date of the annual return for that year. They cannot be deleted before then, even if you close your account.</p>
        <p>When you sign up, we note which ad or link brought you to Reviewlabs (its campaign tags and, for Meta ads, the ad click) so we can see which of our ads work.</p>
        <p>If you set up a storefront, your handle, photo, bio and social links are shown publicly. If you ask about a custom plan, we keep the details you send us so we can reply.</p>
      </Clause>
      <Clause n={4} title="Instagram (AutoDM)">
        <p>If a creator connects their Instagram professional account for AutoDM, we receive from Meta an access token for that account (stored encrypted), its username, name and profile photo, and their recent posts so they can choose which ones to automate.</p>
        <p>When someone comments on that creator&apos;s posts, Meta tells us the comment text, the commenter&apos;s Instagram username and ID, and the post. If the comment matches one of the creator&apos;s automations, we send the commenter the creator&apos;s message in an Instagram DM and keep a record of it: the comment, the username, whether the DM was sent and whether its link was opened. Comments that match no automation are not stored.</p>
        <p>We use this only to send the creator&apos;s automatic replies and to show them their results. We never post, follow, like or message anyone else on a creator&apos;s behalf. A creator can disconnect at any time from the AutoDM page, which deletes the token, their automations and these records. People who comment can ask us to delete their records by writing to {site.supportEmail}; see also our <a href="/data-deletion">data deletion page</a>.</p>
      </Clause>
      <Clause n={5} title="Why we use it">
        <ul>
          <li>To process your payment and deliver the files you bought.</li>
          <li>To send receipts, download links and verification codes by email.</li>
          <li>To show creators their orders and earnings, and pay out what we collected on their behalf.</li>
          <li>To handle refunds, support requests and fraud checks.</li>
          <li>To meet legal and tax record-keeping duties.</li>
        </ul>
      </Clause>
      <Clause n={6} title="Who we share it with">
        <ul>
          <li>The creator whose product you bought, started to buy, or whose lead magnet you filled in: your name, email, phone and answers.</li>
          <li>Razorpay, to process card payments, refunds and plan subscriptions, and PayPal for creators who pay for their plan with PayPal.</li>
          <li>Our bank, to send creators their payouts.</li>
          <li>Supabase, which hosts our database and file storage.</li>
          <li>Our email provider, to send receipts, download links and verification codes.</li>
          <li>Meta (Instagram), for creators who use AutoDM: we send the creator&apos;s replies through Instagram&apos;s API.</li>
          <li>Meta, for our own ads: on our website and when creators sign up or first pay for a plan, we use the Meta Pixel and send the creator&apos;s email and name as a one-way hash, plus IP and browser details, so we can measure our ads. When someone arrives from a Meta ad, we keep the ad click in the _fbc cookie for 90 days. Buyers, lead magnet visitors and creators&apos; own pages are never tracked this way.</li>
        </ul>
        <p>We do not sell personal data.</p>
      </Clause>
      <Clause n={7} title="How long we keep it">
        <p>We keep order and payment records for 8 years, as Indian tax law requires. Other data is deleted when it is no longer needed, or when you ask us to delete it and the law allows it.</p>
      </Clause>
      <Clause n={8} title="Requests from authorities">
        <p>We only share personal data with a public authority when the law requires it. Before responding we check that the request is lawful, and we challenge requests we consider unlawful. We share only the minimum data needed, and we keep a record of every request, our response and the legal reasons for it.</p>
      </Clause>
      <Clause n={9} title="Your rights">
        <p>You can ask to see, correct or delete your personal data, or withdraw your consent, by writing to {site.supportEmail}. We reply within 30 days.</p>
      </Clause>
      <Clause n={10} title="Contact">
        <p>
          Questions or complaints about your data: write to <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a>.
          We acknowledge complaints within 48 hours.
        </p>
      </Clause>
    </LegalPage>
  );
}
