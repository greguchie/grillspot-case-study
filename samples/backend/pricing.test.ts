// Excerpt from GrillSpot (private repo). Trimmed for this case study.
//
// Unit tests for the server's pricing rule: minimum, cap and rounding.
// Run with `node --test` (Node's built-in test runner, no libraries).
import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateOrderTotals, serviceChargeFor } from "./pricing.ts";

// Example settings for these tests only (the real ones live in the
// database): 8%, minimum ₦50, cap ₦3,000.
const settings = {
  service_charge_percent: 8,
  service_charge_min_kobo: 5000,
  service_charge_cap_kobo: 300000,
};

test("minimum: a small order pays at least ₦50", () => {
  // ₦500 → 8% = ₦40 → raised to ₦50
  assert.equal(serviceChargeFor(50000, settings), 5000);
  // Exactly at the boundary: ₦625 → 8% = ₦50
  assert.equal(serviceChargeFor(62500, settings), 5000);
});

test("cap: a large order pays at most ₦3,000", () => {
  // ₦50,000 → 8% = ₦4,000 → capped at ₦3,000
  assert.equal(serviceChargeFor(5000000, settings), 300000);
  // Exactly at the boundary: ₦37,500 → 8% = ₦3,000
  assert.equal(serviceChargeFor(3750000, settings), 300000);
});

test("in range: plain percentage", () => {
  // ₦5,000 → ₦400
  assert.equal(serviceChargeFor(500000, settings), 40000);
});

test("rounding: always whole kobo, half rounds up", () => {
  const s = { ...settings, service_charge_min_kobo: 0 };
  assert.equal(serviceChargeFor(7, s), 1); // 0.56 kobo → 1
  assert.equal(serviceChargeFor(6, s), 0); // 0.48 kobo → 0
  const tenPercent = { ...s, service_charge_percent: 10 };
  assert.equal(serviceChargeFor(5, tenPercent), 1); // exactly 0.5 kobo → 1
  const fractional = { ...s, service_charge_percent: 7.5 };
  assert.equal(serviceChargeFor(333333, fractional), 25000); // 24999.975 → 25000
});

test("nothing to charge for means no service charge", () => {
  assert.equal(serviceChargeFor(0, settings), 0);
});

test("calculateOrderTotals adds everything up", () => {
  const totals = calculateOrderTotals(
    [
      { unitPriceKobo: 250000, quantity: 2 }, // ₦5,000
      { unitPriceKobo: 70000, quantity: 1 }, // ₦700
    ],
    settings,
  );
  assert.deepEqual(totals, {
    subtotalKobo: 570000,
    serviceChargeKobo: 45600, // 8% of ₦5,700 = ₦456
    deliveryFeeKobo: 0,
    totalKobo: 615600,
  });
});
