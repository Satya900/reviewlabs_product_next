import { test } from "node:test";
import assert from "node:assert/strict";

test("phone: E.164, Indian numbers may skip +91", async () => {
  const { normalizePhone } = await import("../src/lib/signup.ts");
  assert.equal(normalizePhone("98765 43210", "IN"), "+919876543210");
  assert.equal(normalizePhone("09876543210", "IN"), "+919876543210");
  assert.equal(normalizePhone("919876543210", "IN"), "+919876543210");
  assert.equal(normalizePhone("+91 98765-43210", "IN"), "+919876543210");
  assert.equal(normalizePhone("12345", "IN"), null);
  assert.equal(normalizePhone("5551234567", "IN"), null); // Indian mobiles start with 6-9
  assert.equal(normalizePhone("+1 (555) 123-4567", "US"), "+15551234567");
  assert.equal(normalizePhone("5551234567", "US"), null); // needs the country code
  assert.equal(normalizePhone("", "US"), null);
});

test("store handle rules", async () => {
  const { handleProblem } = await import("../src/lib/signup.ts");
  assert.equal(handleProblem("satya.creates"), null);
  assert.match(handleProblem("ab") ?? "", /3 to 30/);
  assert.match(handleProblem("admin") ?? "", /reserved/);
  assert.match(handleProblem("bad-name") ?? "", /3 to 30/);
});
