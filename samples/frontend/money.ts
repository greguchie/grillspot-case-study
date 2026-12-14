// Excerpt from GrillSpot (private repo). Trimmed for this case study.

// All money in this app is stored and calculated as integer kobo (₦1 = 100 kobo).
// This is the one place that turns kobo into a naira string for display.
const nairaFormatter = new Intl.NumberFormat("en-NG", {
  style: "currency",
  currency: "NGN",
  // "₦5,600" instead of "₦5,600.00"; kobo still show when there are any.
  trailingZeroDisplay: "stripIfInteger",
});

export function formatNaira(kobo: number): string {
  return nairaFormatter.format(kobo / 100);
}
