# GrillSpot

**A food-ordering marketplace for grill restaurants in Abuja, Nigeria, built full-stack with Next.js, Supabase and Paystack.**

> **Note:** the product's source is private, because it's a business in development. This repo is a case study with selected code excerpts. I'm happy to walk through the full code in an interview.

<p align="center">
  <img src="screenshots/home-mobile.png" alt="Home screen: grilled-food categories and a list of restaurants open now" width="260">
  <img src="screenshots/restaurant-mobile.png" alt="A restaurant's menu with prices and Add buttons" width="260">
  <img src="screenshots/cart-mobile.png" alt="Cart with three items and a naira subtotal" width="260">
</p>

**Live demo:** available on request.

---

## What it does

GrillSpot works like a food-delivery app, but only for grilled food: suya, grilled fish, chicken, asun and bole. It has three kinds of users.

**Customers**
- Browse restaurants by area and food type, with live open/closed status
- Build a cart and pay online through Paystack
- Follow their order live, from "paid" to "delivered"

**Restaurants**
- Get new orders on a live dashboard that rings, even on a flaky phone connection
- Accept or reject orders, then move them through the kitchen step by step
- Manage their menu, photos, prices and opening hours

**Admins**
- Add restaurants and assign their owners
- See every order, with filters by status, restaurant and date
- Manage platform settings

## Tech stack

| Layer | Technology |
|---|---|
| Web app | Next.js (App Router), React, TypeScript (strict), Tailwind CSS |
| Backend | Supabase: Postgres, Row Level Security, Auth (email + Google), Storage, Realtime, Edge Functions (Deno), `pg_cron` |
| Payments | Paystack (Nigerian naira) |
| Hosting | Vercel + Supabase cloud |
| Testing | Node's built-in test runner; a SQL smoke test for access rules |
| Next | A native iOS app in SwiftUI, on the same backend |

## Architecture

The website is a **thin client**. Prices, order rules, permissions and payment confirmation all live in the backend, so a future iOS app can make exactly the same calls and get exactly the same behaviour.

```mermaid
flowchart LR
    subgraph Clients
        WEB["Next.js web app<br/>(customers, restaurants, admin)"]
        IOS["SwiftUI iOS app<br/>(planned)"]
    end

    subgraph Supabase
        AUTH["Auth<br/>(email + Google)"]
        DB[("Postgres<br/>+ Row Level Security")]
        RPC["Database functions<br/>(order status changes)"]
        EF["Edge Functions<br/>create order · verify payment<br/>payment webhook"]
        RT["Realtime"]
        ST["Storage<br/>(photos)"]
        CRON["pg_cron<br/>(auto-cancel unpaid)"]
    end

    PS["Paystack"]

    WEB & IOS -->|"read menus & orders (RLS)"| DB
    WEB & IOS --> AUTH
    WEB & IOS -->|"change order status"| RPC
    WEB & IOS -->|"checkout, verify"| EF
    WEB & IOS -.->|"live updates"| RT
    WEB & IOS --> ST
    RPC --> DB
    EF -->|"prices from DB,<br/>writes order"| DB
    EF -->|"start / verify<br/>transaction"| PS
    PS -->|"signed webhook<br/>(HMAC SHA-512)"| EF
    RT --- DB
    CRON --> DB
```

**Life of an order**
1. The customer taps *Pay*. The app sends only item IDs and quantities to the `create-order` edge function, never prices.
2. `create-order` reads the real prices from the database, works out the total, saves the order as *pending payment* and starts a Paystack transaction.
3. The customer pays in the Paystack popup. Paystack calls a webhook, which checks the signature, amount and currency before marking the order paid. A second check from the order page backs it up.
4. The paid order appears instantly on the restaurant's dashboard. Each status change goes through a database function that checks who is allowed to make it.

More detail: [docs/architecture.md](docs/architecture.md) · [docs/security.md](docs/security.md)

## Engineering highlights

**Never trust the client.** The browser sends what was ordered, not what it costs. The server recalculates every total from database prices, so editing a request can't make food cheaper. The cart's on-screen total uses a display-only copy of the same rule. ([pricing.ts](samples/backend/pricing.ts))

**Money as integer kobo, with tested rules.** All money is stored and calculated in kobo (₦1 = 100 kobo), so there are no floating-point surprises. The pricing rule has unit tests for its edges (minimum, cap, rounding), and a parity test proves the web display and the server can never drift apart. ([pricing.test.ts](samples/backend/pricing.test.ts), [pricing-parity.test.ts](samples/backend/pricing-parity.test.ts))

**Row Level Security, plus a gap found in a security review.** Postgres itself decides which rows each user can see: customers see their own orders, restaurant owners see only paid orders for their restaurant. RLS works on whole rows, so a review found owners could change admin-only columns through the API, and a trigger now blocks that. ([rls-policies-excerpt.sql](samples/database/rls-policies-excerpt.sql), [column-protection-trigger.sql](samples/database/column-protection-trigger.sql))

**Signed, idempotent payment webhooks.** Every webhook is checked with HMAC SHA-512 over the raw body, using a constant-time comparison and a replay window. Marking an order paid is safe to run twice, because the webhook and the browser's check can arrive at the same moment. ([paystack-signature.ts](samples/backend/paystack-signature.ts), [apply-payment.ts](samples/backend/apply-payment.ts))

**Business rules in the database.** The order lifecycle is a state machine inside Postgres: each role may only make certain moves. A scheduled `pg_cron` job cancels orders that were never paid, once, for every client. ([order-status-rpc.sql](samples/database/order-status-rpc.sql), [auto-cancel-job.sql](samples/database/auto-cancel-job.sql))

**Real-time dashboard with a fallback.** New orders arrive through Supabase Realtime and ring a chime. Because phones drop connections, the dashboard also refreshes every minute and whenever the tab comes back into view. ([useNewOrders.ts](samples/frontend/useNewOrders.ts), [LiveRefresh.tsx](samples/frontend/LiveRefresh.tsx))

**Built for slow connections.** Photos are compressed in the browser before upload, with no library. Fonts are self-hosted and trimmed to the weights in use. Pages show loading skeletons while data arrives. ([imageCompress.ts](samples/frontend/imageCompress.ts))

**Google sign-in.** "Continue with Google" uses Supabase Auth's OAuth flow with PKCE. After login, the user is only ever sent back to a path inside the site, so the login can't be used to redirect people elsewhere.

**A backend designed for a second client.** Because all the rules live in Supabase, the planned SwiftUI iOS app needs no business logic of its own: it calls the same functions and gets the same answers.

All samples: [samples/README.md](samples/README.md)

## By the numbers

| | |
|---|---|
| Database tables | 10 |
| Database migrations | 17 |
| Edge functions | 3 |
| Automated tests | 77 (plus a SQL access-rule smoke test) |
| Pages | 29 |

## More screenshots

<p align="center">
  <img src="screenshots/dashboard-laptop.png" alt="Restaurant dashboard: New, In the kitchen and Going out columns of live orders" width="800">
  <br><em>Restaurant dashboard. Customer details are blurred.</em>
</p>

<p align="center">
  <img src="screenshots/admin-laptop.png" alt="Admin orders list with status, restaurant and date filters" width="800">
  <br><em>Admin orders list. Order numbers and totals are blurred.</em>
</p>

## What I learned

### Coming from SwiftUI to React
_To be written._

### Designing a backend two apps can share
_To be written._

### Securing data with RLS
_To be written._

### Taking payments safely
_To be written._

### Real-time updates
_To be written._

### Building for slow connections
_To be written._

### What I'd do differently
_To be written._

## Contact

_To be added._

---

© 2026 Greg. All rights reserved. See [LICENSE.md](LICENSE.md).
