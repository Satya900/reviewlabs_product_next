import { test } from "node:test";
import assert from "node:assert/strict";
import { inPayoutWindow, isValidIfsc, isValidPan, isValidUpi, maskAccountNumber, nextPayoutDate, payoutDetailsError } from "../src/lib/bank-details.ts";

const bank = { pan: "ABCDE1234F", accountName: "Asha Rao", accountNumber: "123456789012", confirmAccountNumber: "1234 5678 9012", ifsc: "hdfc0001234", upi: "" };

test("payout details need a PAN and a bank account or UPI ID", () => {
  assert.equal(payoutDetailsError(bank), null);
  assert.equal(payoutDetailsError({ ...bank, accountName: "", accountNumber: "", confirmAccountNumber: "", ifsc: "", upi: "asha@okhdfcbank" }), null);
  assert.match(payoutDetailsError({ ...bank, pan: "ABCD1234F" })!, /PAN/);
  assert.match(payoutDetailsError({ ...bank, accountName: "", accountNumber: "", confirmAccountNumber: "", ifsc: "" })!, /bank account or a UPI ID/);
  assert.match(payoutDetailsError({ ...bank, confirmAccountNumber: "123456789013" })!, /don't match/);
  assert.match(payoutDetailsError({ ...bank, ifsc: "HDFC1001234" })!, /IFSC/);
  assert.match(payoutDetailsError({ ...bank, upi: "not-a-upi" })!, /UPI/);
});

test("format checks", () => {
  assert.ok(isValidIfsc("SBIN0001234"));
  assert.ok(!isValidIfsc("SBIN1001234"));
  assert.ok(isValidPan("abcde1234f"));
  assert.ok(isValidUpi("9876543210@ybl"));
  assert.ok(!isValidUpi("@ybl"));
  assert.equal(maskAccountNumber("123456789012"), "•••• 9012");
});

test("payouts run on Mondays from 10:00 IST", () => {
  // Monday 21 Dec 2026, 09:00 IST = 03:30 UTC.
  const mon9 = Date.parse("2026-12-21T03:30:00Z");
  assert.equal(nextPayoutDate(mon9).toISOString(), "2026-12-21T04:30:00.000Z"); // 10:00 IST same day
  assert.equal(inPayoutWindow(mon9), false);
  const mon11 = Date.parse("2026-12-21T05:30:00Z"); // 11:00 IST
  assert.equal(inPayoutWindow(mon11), true);
  assert.equal(nextPayoutDate(mon11).toISOString(), "2026-12-28T04:30:00.000Z"); // the next Monday
  const sun = Date.parse("2026-12-27T12:00:00Z"); // Sunday 17:30 IST
  assert.equal(inPayoutWindow(sun), false);
  assert.equal(nextPayoutDate(sun).toISOString(), "2026-12-28T04:30:00.000Z");
});
