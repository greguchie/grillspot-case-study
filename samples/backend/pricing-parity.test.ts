// Excerpt from GrillSpot (private repo). Trimmed for this case study.
//
// The cart's display pricing (web app) and the server's real pricing
// (pricing.ts) are two copies of one rule, because the web app and the edge
// functions are deployed separately. This test fails if they ever drift
// apart, so the cart never shows a different total from what Paystack
// charges.
//
// In the real project the display copy lives in the web app and is imported
// here; for this case study it is inlined below so the sample stands alone.
import { test } from "node:test";
import assert from "node:assert/strict";
import { calculateOrderTotals, type ServiceChargeSettings } from "./pricing.ts";

// --- Web app's display-only copy (inlined) ---------------------------------
interface CartLine {
  priceKobo: number;
  quantity: number;
}

function calculateDisplayTotals(lines: readonly CartLine[], settings: ServiceChargeSettings) {
  const subtotalKobo = lines.reduce((sum, line) => sum + line.priceKobo * line.quantity, 0);
  let serviceChargeKobo = 0;
  if (subtotalKobo > 0) {
    const raw = Math.round((subtotalKobo * settings.service_charge_percent) / 100);
    serviceChargeKobo = Math.min(
      Math.max(raw, settings.service_charge_min_kobo),
      settings.service_charge_cap_kobo,
    );
  }
  const deliveryFeeKobo = 0;
  return {
    subtotalKobo,
    serviceChargeKobo,
    deliveryFeeKobo,
    totalKobo: subtotalKobo + serviceChargeKobo + deliveryFeeKobo,
  };
}
// ---------------------------------------------------------------------------

// Example settings only, chosen to hit the minimum, the cap, fractional
// percentages and a zero percent.
const settingsCases: ServiceChargeSettings[] = [
  { service_charge_percent: 8, service_charge_min_kobo: 5000, service_charge_cap_kobo: 300000 },
  { service_charge_percent: 7.5, service_charge_min_kobo: 0, service_charge_cap_kobo: 250000 },
  { service_charge_percent: 0, service_charge_min_kobo: 5000, service_charge_cap_kobo: 5000 },
];
const prices = [1, 50, 70000, 150000, 250000, 333333, 1999999];
const quantities = [1, 2, 3, 7, 50];

test("web display pricing matches server pricing", () => {
  for (const settings of settingsCases) {
    assert.deepEqual(
      calculateDisplayTotals([], settings),
      calculateOrderTotals([], settings),
    );
    for (const price of prices) {
      for (const quantity of quantities) {
        const lines = [
          { priceKobo: price, quantity },
          { priceKobo: 70000, quantity: 1 },
        ];
        const server = calculateOrderTotals(
          lines.map((l) => ({ unitPriceKobo: l.priceKobo, quantity: l.quantity })),
          settings,
        );
        assert.deepEqual(calculateDisplayTotals(lines, settings), server);
      }
    }
  }
});
