# Code samples

Hand-picked, trimmed excerpts from GrillSpot's private source. They are for reading, not running: there is no `package.json`, and some files import helpers that aren't shown. Every file starts with a note saying it is an excerpt.

## Backend (Supabase Edge Functions, TypeScript)

| Sample | What it shows | Skill |
|---|---|---|
| [paystack-signature.ts](backend/paystack-signature.ts) | Checks a payment webhook really came from Paystack: HMAC-SHA512 of the raw body, constant-time comparison, a 5-minute window against replays | Webhook security |
| [paystack-signature.test.ts](backend/paystack-signature.test.ts) | Tests the signature checks against Node's own crypto, including tampered bodies, wrong keys and replays | Testing security code |
| [apply-payment.ts](backend/apply-payment.ts) | Marks an order paid exactly once, even if the webhook and the browser's check arrive together; refuses wrong amounts or currencies | Idempotent payment handling |
| [pricing.ts](backend/pricing.ts) | The server's pricing rule: money as integer kobo, rounding, a minimum and a cap | Correct money handling |
| [pricing.test.ts](backend/pricing.test.ts) | Unit tests for the minimum, cap and rounding edges (example values, not real fees) | Testing business-critical maths |
| [pricing-parity.test.ts](backend/pricing-parity.test.ts) | Proves the cart's display price and the server's charged price can never drift apart | Keeping two codebases consistent |

## Database (PostgreSQL / Supabase)

| Sample | What it shows | Skill |
|---|---|---|
| [rls-policies-excerpt.sql](database/rls-policies-excerpt.sql) | Row Level Security: customers see their own orders, owners see only paid orders for their restaurant, anyone can browse listed restaurants | Access control in the database |
| [column-protection-trigger.sql](database/column-protection-trigger.sql) | A trigger that stops owners changing admin-only columns, closing a gap RLS can't cover (found in a security review) | Security review and hardening |
| [order-status-rpc.sql](database/order-status-rpc.sql) | The order lifecycle as a state machine, with per-role permission checks, enforced inside Postgres | Business rules shared by every client |
| [auto-cancel-job.sql](database/auto-cancel-job.sql) | A `pg_cron` job that cancels orders never paid for, with the reasoning for doing it in the database | Scheduled jobs and data integrity |

## Frontend (Next.js, React, TypeScript)

| Sample | What it shows | Skill |
|---|---|---|
| [LiveRefresh.tsx](frontend/LiveRefresh.tsx) | A customer's order page updates by itself when the restaurant moves the order on (Supabase Realtime) | Real-time UI |
| [useNewOrders.ts](frontend/useNewOrders.ts) | The restaurant dashboard's live engine: realtime, a polling fallback for flaky mobile connections, a chime and a flashing tab title for new orders | Resilient real-time features |
| [phone.ts](frontend/phone.ts) + [phone.test.ts](frontend/phone.test.ts) | Turns any way of typing a Nigerian phone number into one stored format, with tests | Input normalisation and testing |
| [imageCompress.ts](frontend/imageCompress.ts) | Shrinks photos in the browser before upload, with no library, for slow connections | Performance for real-world networks |
| [money.ts](frontend/money.ts) | The one place kobo becomes a naira string for display | Single source of truth |

## Running the tests

The `*.test.ts` files use Node's built-in test runner. To try them, copy `backend/` and `frontend/` somewhere outside this repo and run `node --test backend/*.test.ts frontend/*.test.ts` (Node 23.6 or later runs TypeScript directly).
