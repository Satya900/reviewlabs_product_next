import { test } from "node:test";
import assert from "node:assert/strict";
import { asCurrency, currencySymbol, decimalStringToMinor, formatMoney, formatPaise, minorToDecimalString, rupeesToPaise } from "../src/lib/money.ts";

test("formats each currency in its own style", () => {
  assert.equal(formatMoney(4999, "USD"), "$49.99");
  assert.equal(formatMoney(150000, "INR"), "₹1,500.00");
  assert.equal(formatPaise(9900), "₹99.00");
  // Unknown or missing currencies fall back to INR, the original store currency.
  assert.equal(formatMoney(100, null), "₹1.00");
  assert.equal(asCurrency("EUR"), "INR");
  assert.equal(currencySymbol("USD"), "$");
});

test("parses typed prices into minor units", () => {
  assert.equal(rupeesToPaise("49"), 4900);
  assert.equal(rupeesToPaise("49.5"), 4950);
  assert.equal(rupeesToPaise("49.505"), null);
  assert.equal(rupeesToPaise("-1"), null);
});

test("converts to and from PayPal's decimal strings", () => {
  assert.equal(minorToDecimalString(4999), "49.99");
  assert.equal(minorToDecimalString(900), "9.00");
  assert.equal(decimalStringToMinor("49.99"), 4999);
  assert.equal(decimalStringToMinor("10"), 1000);
  assert.equal(decimalStringToMinor("1e3"), null);
  assert.equal(decimalStringToMinor(""), null);
});
