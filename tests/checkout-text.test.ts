import { test } from "node:test";
import assert from "node:assert/strict";
import { checkoutDescription } from "../src/lib/checkout-text.ts";

test("checkout descriptions drop characters Razorpay refuses", () => {
  assert.equal(checkoutDescription("📹 CCTV Quotation, GST Invoice aur Dues, Sab Kuch Ek Jagah"), "CCTV Quotation, GST Invoice aur Dues, Sab Kuch Ek Jagah");
  assert.equal(checkoutDescription("GymKhata — ₹399 Lifetime Access"), "GymKhata 399 Lifetime Access");
  assert.equal(checkoutDescription("Café guide + Bonus"), "Cafe guide + Bonus");
  assert.equal(checkoutDescription("🔥🔥"), "Reviewlabs order");
  assert.equal(checkoutDescription("गाइड"), "Reviewlabs order");
  assert.equal(checkoutDescription("x".repeat(400)).length, 250);
});
