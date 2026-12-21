import { Clause, LegalPage } from "@/components/legal-page";
import { formatMoney } from "@/lib/money";
import { site } from "@/lib/site";

export const metadata = {
  title: "Refund policy",
  description: "Refunds and cancellations on Reviewlabs: plan refunds, cancelling your subscription, and how buyers ask creators for a refund on a purchase.",
  alternates: { canonical: "/refund-policy" },
};

export default function RefundPolicy() {
  return (
    <LegalPage
      title="Refund and cancellation policy"

      intro="Products sold on this site are digital files delivered instantly, so they cannot be taken back once downloaded. You still get a refund when something has gone wrong on our side or the creator's. You pay the creator directly through PayPal, so refunds come from the creator's PayPal account."
    >
      <Clause n={1} title="When you get a refund">
        <ul>
          <li>You were charged but did not receive the file, and we cannot deliver it within 48 hours of you contacting us.</li>
          <li>The file is corrupted or will not open, and the creator cannot send a working copy.</li>
          <li>You received a different product from the one described on the page.</li>
          <li>You were charged more than once for the same order.</li>
        </ul>
      </Clause>
      <Clause n={2} title="When we cannot refund">
        <ul>
          <li>You changed your mind after the file was delivered.</li>
          <li>You bought the wrong product by mistake and have already downloaded it.</li>
          <li>The content did not meet personal expectations that the product page did not promise.</li>
        </ul>
      </Clause>
      <Clause n={3} title="How to ask">
        <p>
          Email <a href={`mailto:${site.supportEmail}`}>{site.supportEmail}</a> within {site.refundWindowDays} days of purchase.
          Include your order ID from the receipt email and a short description of the problem. We reply within one working day
          and pass approved refunds to the creator, who issues them. You can also reply to your receipt email to reach the
          creator directly.
        </p>
      </Clause>
      <Clause n={4} title="How refunds are paid">
        <p>
          The creator refunds you through PayPal, to the PayPal account or card you paid with. PayPal and your card issuer
          decide how long it takes to show. A full refund ends your access to the files. If a refund you are owed does not
          arrive, you can also open a dispute with PayPal.
        </p>
      </Clause>
      <Clause n={5} title="Orders cannot be cancelled">
        <p>Delivery is instant, so there is no window to cancel an order before it is fulfilled. Use the refund process above instead.</p>
      </Clause>
      <Clause n={6} title="Creator and Pro subscriptions">
        <p>
          Plan payments (Creator {formatMoney(site.creatorMonthlyCents, "USD")} monthly or {formatMoney(site.creatorYearlyCents, "USD")} yearly; Pro {formatMoney(site.proMonthlyCents, "USD")} monthly or {formatMoney(site.proYearlyCents, "USD")} yearly) are not
          refundable for a period that has started, except for a duplicate or mistaken charge. Creators can cancel any time and won&apos;t be charged for the next period.
          Individual product pages may carry the seller&apos;s own refund policy, which applies to purchases on that page.
          Free downloads from lead magnets involve no payment, so there is nothing to refund.
        </p>
      </Clause>
    </LegalPage>
  );
}
