// Excerpt from GrillSpot (private repo). Trimmed for this case study.
//
// Checks that a payment webhook really came from Paystack before we trust it.
// No imports: runs in Deno (Supabase edge functions) and Node (unit tests),
// both of which provide the Web Crypto API as `crypto.subtle`.

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

// Byte arrays here are always backed by a plain ArrayBuffer (what
// Web Crypto requires), hence Uint8Array<ArrayBuffer>.
type Bytes = Uint8Array<ArrayBuffer>;

async function hmacSha512Hex(key: string, message: Bytes): Promise<string> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-512" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", cryptoKey, message));
}

/**
 * Compares two strings in constant time, so an attacker can't learn the
 * right signature one character at a time from how long we take to reject.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

const HEX_128 = /^[0-9a-f]{128}$/;

/**
 * `x-paystack-signature`: lowercase hex HMAC-SHA512 of the RAW request body,
 * keyed with the Paystack secret key. (Raw bytes matter: re-serialising the
 * parsed JSON can change spacing and break the signature.)
 */
export async function verifyXPaystackSignature(
  rawBody: Bytes,
  header: string | null,
  secretKey: string,
): Promise<boolean> {
  if (!header || !secretKey) return false;
  const given = header.trim().toLowerCase();
  if (!HEX_128.test(given)) return false;
  return timingSafeEqual(await hmacSha512Hex(secretKey, rawBody), given);
}

/**
 * Paystack's newer `Paystack-Signature` header:
 *   t=<unix seconds>,v1=<key id>:<hex sig>[,v1=...]
 * Each signature is HMAC-SHA512 of `${t}.${rawBody}` keyed with the
 * webhook signing secret. Events older/newer than 5 minutes are
 * rejected to stop replays (someone re-sending a captured request).
 */
export async function verifyPaystackSignatureHeader(
  rawBody: Bytes,
  header: string | null,
  signingSecret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): Promise<boolean> {
  if (!header || !signingSecret) return false;
  let t: number | null = null;
  const signatures: string[] = [];
  for (const part of header.split(",")) {
    const eq = part.indexOf("=");
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (key === "t") {
      if (t !== null || !/^\d+$/.test(value)) return false;
      t = Number(value);
    } else if (key === "v1") {
      const colon = value.indexOf(":");
      if (colon !== -1) signatures.push(value.slice(colon + 1));
    }
  }
  if (t === null || signatures.length === 0) return false;
  if (Math.abs(nowSeconds - t) > 300) return false;

  const prefix = encoder.encode(`${t}.`);
  const message = new Uint8Array(prefix.length + rawBody.length);
  message.set(prefix);
  message.set(rawBody, prefix.length);
  const expected = await hmacSha512Hex(signingSecret, message);
  return signatures.some((sig) => HEX_128.test(sig) && timingSafeEqual(expected, sig));
}
