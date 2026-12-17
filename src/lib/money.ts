// Amounts are integers in minor units of their currency: paise for INR, cents
// for USD (the database's *_paise columns hold the same).
export type Currency = "INR" | "USD";

const formatters: Record<Currency, Intl.NumberFormat> = {
  INR: new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }),
  USD: new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2 }),
};

export function asCurrency(value: string | null | undefined): Currency {
  return value === "USD" ? "USD" : "INR";
}

export function formatMoney(minor: number, currency: string | null | undefined): string {
  return formatters[asCurrency(currency)].format(minor / 100);
}

export function formatPaise(paise: number): string {
  return formatMoney(paise, "INR");
}

export const currencySymbol = (currency: string | null | undefined) => (asCurrency(currency) === "USD" ? "$" : "₹");

// "499" or "499.50" -> 49950. Returns null for invalid input. Works for any
// currency with two decimals (INR, USD).
export function rupeesToPaise(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  const [whole, frac = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

export const parseMoney = rupeesToPaise;

export function paiseToRupeesString(paise: number): string {
  return (paise / 100).toFixed(2).replace(/\.00$/, "");
}

// PayPal's amount.value: "12.50".
export const minorToDecimalString = (minor: number) => (minor / 100).toFixed(2);

// "12.50" -> 1250, or null when it isn't a plain two-decimal amount.
export function decimalStringToMinor(value: string): number | null {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) return null;
  return rupeesToPaise(value);
}
