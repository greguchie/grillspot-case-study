// Excerpt from GrillSpot (private repo). Trimmed for this case study.
//
// Unit tests for the webhook signature checks, using Node's built-in test
// runner. All secrets below are obviously fake.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  timingSafeEqual,
  verifyPaystackSignatureHeader,
  verifyXPaystackSignature,
} from "./paystack-signature.ts";

const SECRET = "test_secret";
const body = new TextEncoder().encode('{"event":"charge.success","data":{"amount":500000}}');
// Reference signature computed with Node's own crypto, independently of
// the Web Crypto code under test.
const goodSig = createHmac("sha512", SECRET).update(body).digest("hex");

test("x-paystack-signature: accepts the right HMAC", async () => {
  assert.equal(await verifyXPaystackSignature(body, goodSig, SECRET), true);
  assert.equal(await verifyXPaystackSignature(body, goodSig.toUpperCase(), SECRET), true);
});

test("x-paystack-signature: rejects tampering, wrong key, junk", async () => {
  const tampered = new TextEncoder().encode('{"event":"charge.success","data":{"amount":1}}');
  assert.equal(await verifyXPaystackSignature(tampered, goodSig, SECRET), false);
  assert.equal(await verifyXPaystackSignature(body, goodSig, "wrong_secret"), false);
  assert.equal(await verifyXPaystackSignature(body, null, SECRET), false);
  assert.equal(await verifyXPaystackSignature(body, "abc", SECRET), false);
  assert.equal(await verifyXPaystackSignature(body, goodSig, ""), false);
});

test("Paystack-Signature header (newer scheme)", async () => {
  const signingSecret = "test_webhook_secret";
  const t = 1_800_000_000;
  const sig = createHmac("sha512", signingSecret).update(`${t}.`).update(body).digest("hex");
  const header = `t=${t},v1=key_a:${"0".repeat(128)},v1=key_b:${sig}`;
  assert.equal(await verifyPaystackSignatureHeader(body, header, signingSecret, t + 10), true);
  // Replay outside the 5-minute window
  assert.equal(await verifyPaystackSignatureHeader(body, header, signingSecret, t + 301), false);
  // Wrong secret / missing header
  assert.equal(await verifyPaystackSignatureHeader(body, header, "wrong_secret", t), false);
  assert.equal(await verifyPaystackSignatureHeader(body, null, signingSecret, t), false);
});

test("timingSafeEqual", () => {
  assert.equal(timingSafeEqual("abc", "abc"), true);
  assert.equal(timingSafeEqual("abc", "abd"), false);
  assert.equal(timingSafeEqual("abc", "abcd"), false);
});
