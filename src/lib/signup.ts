import { HANDLE_PATTERN, RESERVED_HANDLES } from "./storefront.ts";

// Signup rules shared by the form and the server action.

// A phone number as +<country code><number> (E.164), or null if it isn't one.
// An Indian number may be typed without +91.
export function normalizePhone(raw: string, country: string): string | null {
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (trimmed.startsWith("+")) return /^[1-9][0-9]{6,14}$/.test(digits) ? `+${digits}` : null;
  if (country === "IN") {
    const local = digits.replace(/^(91|0)(?=[6-9][0-9]{9}$)/, "");
    return /^[6-9][0-9]{9}$/.test(local) ? `+91${local}` : null;
  }
  return null;
}

// Why a store handle can't be used, or null if it's fine (availability aside).
export function handleProblem(handle: string): string | null {
  if (!HANDLE_PATTERN.test(handle)) return "Your store link needs 3 to 30 characters: letters, numbers, dots and underscores.";
  if (RESERVED_HANDLES.has(handle)) return "That store link is reserved. Try another.";
  return null;
}
