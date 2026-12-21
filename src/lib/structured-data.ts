import { site } from "./site.ts";
import { planPrices, type PlanCurrency } from "./plans.ts";

// Schema.org JSON-LD for search engines and AI answers, serialised for a
// <script type="application/ld+json"> tag.

const BASE = process.env.NEXT_PUBLIC_APP_URL ?? "https://reviewlabs.space";

const json = (data: object) => JSON.stringify(data).replace(/</g, "\\u003c");

const organization = {
  "@type": "Organization",
  "@id": `${BASE}/#organization`,
  name: site.name,
  legalName: site.legalName,
  url: BASE,
  logo: `${BASE}/apple-icon.png`,
  email: site.supportEmail,
  address: { "@type": "PostalAddress", addressLocality: site.city, addressCountry: "IN" },
  founder: { "@type": "Person", name: site.founder, jobTitle: "Founder", sameAs: [site.founderLinkedIn] },
};

// The About page: the founder.
export function founderJsonLd(): string {
  return json({
    "@context": "https://schema.org",
    "@type": "Person",
    name: site.founder,
    jobTitle: "Founder",
    worksFor: { "@id": `${BASE}/#organization`, "@type": "Organization", name: site.legalName },
    homeLocation: { "@type": "Place", name: `${site.city}, India` },
    sameAs: [site.founderLinkedIn],
  });
}

// The home page: who we are, and the site itself.
export function siteJsonLd(): string {
  return json({
    "@context": "https://schema.org",
    "@graph": [organization, { "@type": "WebSite", "@id": `${BASE}/#website`, name: site.name, url: BASE, publisher: { "@id": `${BASE}/#organization` } }],
  });
}

// The product and its plans, in both billing currencies.
export function softwareJsonLd(): string {
  const offers = (["USD", "INR"] as PlanCurrency[]).flatMap((currency) =>
    (["creator", "pro"] as const).map((tier) => ({
      "@type": "Offer",
      name: `${tier === "pro" ? "Pro" : "Creator"} plan, monthly${currency === "INR" ? " (India)" : ""}`,
      price: (planPrices(currency)[tier].month / 100).toFixed(2),
      priceCurrency: currency,
      url: `${BASE}/pricing`,
    })),
  );
  return json({
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: site.name,
    url: BASE,
    description: site.description,
    applicationCategory: "BusinessApplication",
    operatingSystem: "Web",
    publisher: organization,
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
