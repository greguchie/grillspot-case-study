// Excerpt from GrillSpot (private repo). Trimmed for this case study.

// Accepts a Nigerian phone number typed as 080..., 070..., +234...,
// or 234..., and always returns it as +234XXXXXXXXXX (the one format we
// store). Returns null if the input isn't 11 local digits.
export function normalizePhone(input: string): string | null {
  const digits = input.replace(/[^\d+]/g, "");

  if (digits.startsWith("+234") && digits.length === 14) {
    return digits;
  }
  if (digits.startsWith("234") && digits.length === 13) {
    return `+${digits}`;
  }
  if (digits.startsWith("0") && digits.length === 11) {
    return `+234${digits.slice(1)}`;
  }
  return null;
}

/** "+2348010000001" → "+234 801 000 0001", easier to read and say aloud. */
export function formatPhone(phone: string): string {
  return phone.replace(/^(\+234)(\d{3})(\d{3})(\d{4})$/, "$1 $2 $3 $4");
}
