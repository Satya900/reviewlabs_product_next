// Razorpay refuses a payment whose description has characters outside plain
// text (emoji in a product title, for one), so Checkout gets a cleaned copy.
// Pure, for unit tests.
export function checkoutDescription(title: string, fallback = "Reviewlabs order"): string {
  const clean = title
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9 .,&()'+:\/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 250)
    .trim();
  return /[A-Za-z0-9]/.test(clean) ? clean : fallback;
}
