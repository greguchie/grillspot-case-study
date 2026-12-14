// Excerpt from GrillSpot (private repo). Trimmed for this case study.
// All phone numbers below are made-up examples.
import test from "node:test";
import assert from "node:assert/strict";
import { formatPhone, normalizePhone } from "./phone.ts";

test("normalizes a local 080... number", () => {
  assert.equal(normalizePhone("08012345678"), "+2348012345678");
});

test("normalizes a number with spaces and dashes", () => {
  assert.equal(normalizePhone("0801 234-5678"), "+2348012345678");
});

test("accepts an already-international number", () => {
  assert.equal(normalizePhone("+2348012345678"), "+2348012345678");
});

test("accepts 234... without the plus", () => {
  assert.equal(normalizePhone("2348012345678"), "+2348012345678");
});

test("rejects the wrong number of digits", () => {
  assert.equal(normalizePhone("080123456"), null);
});

test("rejects a non-Nigerian-looking number", () => {
  assert.equal(normalizePhone("12345"), null);
});

test("formatPhone groups the digits, and leaves anything unexpected alone", () => {
  assert.equal(formatPhone("+2348012345678"), "+234 801 234 5678");
  assert.equal(formatPhone("0700-GRILL"), "0700-GRILL");
});
