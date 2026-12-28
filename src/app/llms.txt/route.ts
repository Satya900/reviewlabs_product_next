import { creatorFeatures, premiumCopy, priceLabel, proFeatures, TRIAL_LIMITS, yearlySaving } from "@/lib/plans";
import { site } from "@/lib/site";

// /llms.txt (llmstxt.org): a plain-text summary of Reviewlabs for AI assistants.
// Google ignores it; other AI tools may read it. Built from the same settings as
// the pages, so prices and policies can't drift from what the site says.
const BASE = process.env.NEXT_PUBLIC_APP_URL ?? "https://reviewlabs.space";

const list = (items: string[]) => items.map((i) => `- ${i}`).join("\n");

export function GET() {
  const body = `# ${site.name}

> ${site.entityLine}

${site.name} lets an independent creator put a digital product online from one link: a payment page with card checkout, instant delivery of the file, a link-in-bio storefront and free lead magnets. It is a product of ${site.legalName}, ${site.entity}, based in ${site.city}, India. ${site.name} is not related to other products called "ReviewLab".

## Key facts

- Platform fee: 0% on every sale, on every plan. The only charge on a sale is the payment gateway's, passed on at cost and shown on each sale.
- Plans (US dollars, for every creator wherever they live): Creator ${priceLabel("creator", "month")}/month or ${priceLabel("creator", "year")}/year; Pro ${priceLabel("pro", "month")}/month or ${priceLabel("pro", "year")}/year. Yearly costs the same as 10 months (${yearlySaving("creator")} saved on Creator, ${yearlySaving("pro")} on Pro).
- Free trial: ${site.trialDays} days, no card needed, with ${TRIAL_LIMITS.pages} product page and ${TRIAL_LIMITS.leadMagnets} lead magnet.
- Buyers pay by debit or credit card in US dollars, through Razorpay. ${site.name} never sees card details.
- Delivery: the download button appears as soon as the payment is confirmed, and a receipt with the same links goes to the buyer by email. Download links do not expire, and buyers can request them again by email.
- Payouts: every Monday, sales at least 7 days old, minus the gateway charge and any refunds, are paid to the creator's bank account, settled in their local currency as the applicable rules and regulations require.
- Refunds: files are delivered instantly, so buyers get a refund when something went wrong: the file never arrived, will not open, is not the product described, or they were charged twice. They ask within ${site.refundWindowDays} days of purchase. A refund goes back to the buyer's card, comes off the creator's earnings and ends the buyer's access. Full terms: ${BASE}/refund-policy
- Storefront address: ${BASE.replace(/^https?:\/\//, "")}/@yourname

## What creators sell

Anything that fits in a file or a link: ebooks, PDFs, Notion and Canva templates, Lightroom presets, study notes, workbooks, sample packs and more.

## Creator plan

${list(creatorFeatures)}

## Pro plan

${list(proFeatures)}

Pro-only tools in detail:
${list(Object.values(premiumCopy).map((f) => `${f.title}: ${f.body}`))}

## Pages

- [Home](${BASE}/): what ${site.name} is and how selling works
- [Features](${BASE}/features): payment pages, delivery, storefront, lead magnets, analytics and payouts
- [How it works](${BASE}/how-it-works): the steps for the creator and the buyer, and how failed payments are handled
- [Pricing](${BASE}/pricing): Creator and Pro plans, the plan comparison and pricing questions
- [Custom plan](${BASE}/custom): for high-volume creators who need a tailored plan or help setting up
- [About](${BASE}/about): who builds ${site.name} and why
- [Contact](${BASE}/contact): help with an order, a refund or selling

## Policies

- [Terms of use](${BASE}/terms)
- [Privacy policy](${BASE}/privacy)
- [Refund policy](${BASE}/refund-policy)
- [Delivery policy](${BASE}/delivery-policy)
- [Data deletion](${BASE}/data-deletion)

## Contact

- Email: ${site.supportEmail} (a person replies within one working day)
- Founder: ${site.founder}, ${site.founderLinkedIn}
`;
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
