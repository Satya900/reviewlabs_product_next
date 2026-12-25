// Business details shown on the marketing, contact and policy pages.
export const site = {
  name: "Reviewlabs",
  tagline: "Sell your ebooks. Online.",
  description: "Payment pages, a link-in-bio storefront and lead magnets for creators who sell ebooks, templates and other digital files, with 0% platform fee.",
  // Reviewlabs is a product (brand) of Veyrn Labs, a sole proprietorship
  // registered for GST in the proprietor's name.
  legalName: "Veyrn Labs",
  founder: "Satyabrata Mohanty",
  founderLinkedIn: "https://www.linkedin.com/in/satyabratame",
  city: "Bengaluru",
  entity: "a sole proprietorship of Satyabrata Mohanty",
  supportEmail: "satyabrata@veyrnlabs.com",
  // Plan prices in US cents. Yearly = 10 months.
  creatorMonthlyCents: 900,
  creatorYearlyCents: 9000,
  proMonthlyCents: 2900,
  proYearlyCents: 29000,
  // For creators in India (billed in rupees through Razorpay), in paise, GST
  // included. Yearly = 10 months.
  creatorMonthlyPaise: 79900,
  creatorYearlyPaise: 799000,
  proMonthlyPaise: 199900,
  proYearlyPaise: 1999000,
  trialDays: 7,
  refundWindowDays: 7,
  policiesUpdated: "25 December 2026",
};

export const legalLinks = [
  { href: "/terms", label: "Terms of use" },
  { href: "/privacy", label: "Privacy policy" },
  { href: "/refund-policy", label: "Refund policy" },
  { href: "/delivery-policy", label: "Delivery policy" },
  { href: "/contact", label: "Contact us" },
];
