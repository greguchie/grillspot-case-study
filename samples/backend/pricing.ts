// Excerpt from GrillSpot (private repo). Trimmed for this case study.
//
// AUTHORITATIVE order pricing — the numbers customers are actually charged.
//
// Used by the `create-order` edge function with prices read fresh from the
// database (never from the request). The web cart has a display-only copy;
// a parity test (pricing-parity.test.ts) checks the two always agree.
//
// Rule:
//   subtotal       = Σ unit_price_kobo × quantity
//   service_charge = round(subtotal × percent / 100), clamped to [min, cap]
//                    (0 when there is nothing to charge for)
//   delivery_fee   = 0 in this version
//   total          = subtotal + service_charge + delivery_fee
//
// The percent, minimum and cap are settings stored in the database, not
// hard-coded here. All values are integer kobo (₦1 = 100 kobo), so there are
// no floating-point rounding surprises. This file has no imports so it runs
// unchanged in Deno (edge functions) and Node (unit tests).

export interface ServiceChargeSettings {
  service_charge_percent: number;
  service_charge_min_kobo: number;
  service_charge_cap_kobo: number;
}

export interface PricedLine {
  unitPriceKobo: number;
  quantity: number;
}

export interface OrderTotals {
  subtotalKobo: number;
  serviceChargeKobo: number;
  deliveryFeeKobo: number;
  totalKobo: number;
}

// Not charged in this version.
export const DELIVERY_FEE_KOBO = 0;

export function serviceChargeFor(
  subtotalKobo: number,
  settings: ServiceChargeSettings,
): number {
  if (subtotalKobo <= 0) return 0;
  // Math.round keeps it a whole number of kobo (percent can be e.g. 7.5).
  const raw = Math.round((subtotalKobo * settings.service_charge_percent) / 100);
  return Math.min(
    Math.max(raw, settings.service_charge_min_kobo),
    settings.service_charge_cap_kobo,
  );
}

export function calculateOrderTotals(
  lines: readonly PricedLine[],
  settings: ServiceChargeSettings,
): OrderTotals {
  const subtotalKobo = lines.reduce(
    (sum, line) => sum + line.unitPriceKobo * line.quantity,
    0,
  );
  const serviceChargeKobo = serviceChargeFor(subtotalKobo, settings);
  const deliveryFeeKobo = DELIVERY_FEE_KOBO;
  return {
    subtotalKobo,
    serviceChargeKobo,
    deliveryFeeKobo,
    totalKobo: subtotalKobo + serviceChargeKobo + deliveryFeeKobo,
  };
}
