import { site } from "./site.ts";
import { PLAN_PRICES } from "./plans.ts";

// Schema.org JSON-LD for search engines and AI answers, serialised for a
// <script type="application/ld+json"> tag.

const BASE = process.env.NEXT_PUBLIC_APP_URL ?? "https://reviewlabs.space";

const json = (data: object) => JSON.stringify(data).replace(/</g, "\\u003c");

const ORG_ID = `${BASE}/#organization`;
const FOUNDER_ID = `${BASE}/#founder`;
const SOFTWARE_ID = `${BASE}/#software`;

// One Organization everywhere: the Reviewlabs brand, legally Veyrn Labs. Other
// blocks point at it by @id instead of describing it again.
const organization = {
  "@type": "Organization",
  "@id": ORG_ID,
  name: site.name,
  legalName: site.legalName,
  description: site.entityLine,
  url: BASE,
  logo: `${BASE}/apple-icon.png`,
  email: site.supportEmail,
  address: { "@type": "PostalAddress", addressLocality: site.city, addressCountry: "IN" },
  founder: { "@id": FOUNDER_ID },
};

const founder = {
  "@type": "Person",
  "@id": FOUNDER_ID,
  name: site.founder,
  jobTitle: "Founder",
  worksFor: { "@id": ORG_ID },
  sameAs: [site.founderLinkedIn],
};

// The About page: the founder.
export function founderJsonLd(): string {
  return json({
    "@context": "https://schema.org",
    "@graph": [{ ...founder, homeLocation: { "@type": "Place", name: `${site.city}, India` } }, organization],
  });
}

// The home page: who we are, and the site itself.
export function siteJsonLd(): string {
  return json({
    "@context": "https://schema.org",
    "@graph": [organization, founder, { "@type": "WebSite", "@id": `${BASE}/#website`, name: site.name, url: BASE, publisher: { "@id": ORG_ID } }],
  });
}

// The product and its plans, monthly and yearly, at the US dollar prices the site shows.
export function softwareJsonLd(): string {
  const offers = (["creator", "pro"] as const).flatMap((tier) =>
    (["month", "year"] as const).map((interval) => ({
      "@type": "Offer",
      name: `${tier === "pro" ? "Pro" : "Creator"} plan, ${interval === "year" ? "yearly" : "monthly"}`,
      price: (PLAN_PRICES[tier][interval] / 100).toFixed(2),
      priceCurrency: "USD",
      priceSpecification: {
        "@type": "UnitPriceSpecification",
        price: (PLAN_PRICES[tier][interval] / 100).toFixed(2),
        priceCurrency: "USD",
        billingDuration: interval === "year" ? "P1Y" : "P1M",
      },
      availability: "https://schema.org/InStock",
      url: `${BASE}/pricing`,
    })),
  );
  return json({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    "@id": SOFTWARE_ID,
    name: site.name,
    url: BASE,
    description: site.description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    publisher: { "@id": ORG_ID },
    offers,
  });
}

// A creator's product page.
export function productJsonLd(p: { title: string; description: string; url: string; image?: string | null; amountPaise: number; currency: string; seller: string }): string {
  return json({
    "@context": "https://schema.org",
    "@type": "Product",
    name: p.title,
    description: p.description || undefined,
    image: p.image || undefined,
    url: p.url,
    offers: {
      "@type": "Offer",
      price: (p.amountPaise / 100).toFixed(2),
      priceCurrency: p.currency,
      availability: "https://schema.org/InStock",
      url: p.url,
      seller: { "@type": "Person", name: p.seller },
    },
  });
}

// A marketing page under the home page: its breadcrumb trail, and the page as
// part of the site, about the product.
export function pageJsonLd(p: { name: string; path: string; description: string; updated?: string }): string {
  const url = `${BASE}${p.path}`;
  return json({
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": `${url}#webpage`, url, name: p.name, description: p.description, isPartOf: { "@id": `${BASE}/#website` }, about: { "@id": SOFTWARE_ID }, breadcrumb: { "@id": `${url}#breadcrumb` }, ...(p.updated ? { dateModified: p.updated } : {}) },
      {
        "@type": "BreadcrumbList",
        "@id": `${url}#breadcrumb`,
        itemListElement: [
          { "@type": "ListItem", position: 1, name: site.name, item: BASE },
          { "@type": "ListItem", position: 2, name: p.name, item: url },
        ],
      },
    ],
  });
}
