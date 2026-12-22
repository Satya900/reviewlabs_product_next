// Creator payout details and the payout schedule. Pure (no app imports) so it
// can be unit tested and used on both the client and the server.

export const PAYOUT_MIN_PAISE = 50_000; // ₹500; smaller balances roll over to the next week
export const PAYOUT_HOLD_DAYS = 7; // keep in sync with creator_balances.available_paise (0042)

export function normalizeIfsc(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

// 4 letters (bank), a zero, then 6 letters or digits (branch).
export function isValidIfsc(value: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(normalizeIfsc(value));
}

export function normalizeAccountNumber(value: string): string {
  return value.replace(/[\s-]+/g, "");
}

// Indian bank account numbers are 9 to 18 digits.
export function isValidAccountNumber(value: string): boolean {
  return /^\d{9,18}$/.test(normalizeAccountNumber(value));
}

export function cleanHolderName(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeUpi(value: string): string {
  return value.trim().toLowerCase();
}

// name@handle, as UPI apps show it.
export function isValidUpi(value: string): boolean {
  return /^[a-z0-9._-]{2,256}@[a-z][a-z0-9.-]{1,63}$/.test(normalizeUpi(value));
}

export function normalizePan(value: string): string {
  return value.replace(/\s+/g, "").toUpperCase();
}

// 5 letters, 4 digits, 1 letter (ABCDE1234F).
export function isValidPan(value: string): boolean {
  return /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(normalizePan(value));
}

export type PayoutDetailsInput = {
  pan: string;
  accountName: string;
  accountNumber: string;
  confirmAccountNumber: string;
  ifsc: string;
  upi: string;
};

// First problem with the details, or null when they're fine. A PAN and either
// a bank account or a UPI ID are needed.
export function payoutDetailsError(input: PayoutDetailsInput): string | null {
  if (!isValidPan(input.pan)) return "Enter your PAN, like ABCDE1234F";
  const hasBank = Boolean(input.accountName.trim() || input.accountNumber.trim() || input.ifsc.trim());
  const hasUpi = Boolean(input.upi.trim());
  if (!hasBank && !hasUpi) return "Add a bank account or a UPI ID to get paid";
  if (hasBank) {
    const name = cleanHolderName(input.accountName);
    if (name.replace(/[^\p{L}]/gu, "").length < 3 || name.length > 100) return "Enter the account holder's name as the bank has it";
    if (!/^[\p{L}\p{M} .'&-]+$/u.test(name)) return "The account holder's name can only have letters, spaces and . ' & -";
    if (!isValidAccountNumber(input.accountNumber)) return "Enter a valid account number (9 to 18 digits)";
    if (normalizeAccountNumber(input.accountNumber) !== normalizeAccountNumber(input.confirmAccountNumber)) return "The two account numbers don't match";
    if (!isValidIfsc(input.ifsc)) return "Enter a valid IFSC, like HDFC0001234";
  }
  if (hasUpi && !isValidUpi(input.upi)) return "Enter a valid UPI ID, like name@okhdfcbank";
  return null;
}

export function maskAccountNumber(value: string): string {
  const n = normalizeAccountNumber(value);
  return n.length <= 4 ? n : `•••• ${n.slice(-4)}`;
}

const IST_MS = 5.5 * 3600_000;
const PAYOUT_HOUR_IST = 10;

// Payouts go out on Mondays from 10:00 IST. The next run at or after `now`.
export function nextPayoutDate(now = Date.now()): Date {
  const ist = new Date(now + IST_MS);
  const daysToMonday = (8 - ist.getUTCDay()) % 7;
  const run = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + daysToMonday, PAYOUT_HOUR_IST) - IST_MS;
  return new Date(run >= now ? run : run + 7 * 86_400_000);
}

// True during a Monday from 10:00 IST to midnight: the weekly run's window.
export function inPayoutWindow(now = Date.now()): boolean {
  const ist = new Date(now + IST_MS);
  return ist.getUTCDay() === 1 && ist.getUTCHours() >= PAYOUT_HOUR_IST;
}
