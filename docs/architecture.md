# Architecture

How GrillSpot is put together, and why. This goes one level deeper than the [README](../README.md). It describes the shape of the system, not every table or endpoint.

## The big idea: a thin client

All the rules that matter live in the backend (Supabase), not in the website:

- **what things cost** (edge functions read prices from the database)
- **who can see what** (Row Level Security in Postgres)
- **who can change what** (database functions and triggers)
- **whether a payment is real** (edge functions checking Paystack)

The Next.js web app reads data and calls those functions. It doesn't decide anything that would matter if someone bypassed it. This has two benefits:

1. **Security.** Anyone can call a public API directly, without the website. If the rules only lived in the website, they'd be suggestions.
2. **A second client for free.** A native SwiftUI iOS app is planned. Because the rules are in the backend, it needs no business logic of its own and can't get them subtly wrong.

(For SwiftUI developers: think of the backend as the model layer, and the web and iOS apps as two different sets of views on top of it.)

## Components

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

| Piece | Job |
|---|---|
| **Next.js web app** | Server-rendered pages for customers, restaurant owners and admins. Reads data with the signed-in user's own permissions, so Row Level Security applies to every query. |
| **Postgres + RLS** | The single source of truth. Every table has Row Level Security on; no table is left open. |
| **Database functions** | Changes with rules attached, such as moving an order to the next status. Clients call these instead of writing to tables directly. |
| **Edge Functions** (Deno, TypeScript) | The three jobs that need secrets or a trusted server: creating an order, verifying a payment, and receiving Paystack's webhook. |
| **Realtime** | Pushes order changes to open pages, so dashboards and order pages update by themselves. |
| **Storage** | Menu and restaurant photos, compressed in the browser before upload. |
| **pg_cron** | Scheduled jobs inside the database, such as cancelling orders that were never paid. |
| **Paystack** | Card and bank payments in naira. |

## Life of an order

### 1. Checkout: the client sends *what*, never *how much*

When the customer taps *Pay*, the web app calls the `create-order` edge function with the restaurant, the item IDs and the quantities. No prices are sent; if they were, they'd be ignored.

The function then:
- checks the customer is signed in, the restaurant is open, and every item is available and belongs to that restaurant
- reads every item's **current price from the database**
- works out the total with one shared pricing rule, in integer kobo ([pricing.ts](../samples/backend/pricing.ts))
- saves the order as `pending_payment`
- starts a Paystack transaction for exactly that amount, and returns it to the browser

The cart shows a total before this happens, using a display-only copy of the same pricing rule. A parity test fails if the two copies ever disagree, so the number on screen is always the number charged ([pricing-parity.test.ts](../samples/backend/pricing-parity.test.ts)).

### 2. Payment: two paths, one rule

The customer pays in Paystack's popup. Two things then try to confirm the payment:

- **The webhook.** Paystack calls our `paystack-webhook` function. It checks the signature first ([paystack-signature.ts](../samples/backend/paystack-signature.ts)) and ignores anything unsigned.
- **The order page.** When the popup closes, the browser asks `verify-payment` to check with Paystack directly. This covers a slow or missing webhook.

Both use **the same function** to apply the result ([apply-payment.ts](../samples/backend/apply-payment.ts)). It checks the amount and currency match the order, and only updates an order that isn't paid yet. If both arrive at the same moment, exactly one of them changes the order, and the other sees it's already done.

### 3. Unpaid orders clean themselves up

If the customer closes the popup and never pays, the order would sit at `pending_payment` forever. A `pg_cron` job inside Postgres cancels these after a while ([auto-cancel-job.sql](../samples/database/auto-cancel-job.sql)).

Doing it in the database means every client sees the same clean data, instead of each one having to remember to treat old pending orders as cancelled. If a payment does arrive after the cancel (a slow customer), the payment rule revives the order, because the customer's money was taken.

### 4. The restaurant takes over, live

A paid order becomes visible to the restaurant's owner. Row Level Security only shows owners paid orders for their own restaurant ([rls-policies-excerpt.sql](../samples/database/rls-policies-excerpt.sql)). It arrives on the dashboard in real time and rings ([useNewOrders.ts](../samples/frontend/useNewOrders.ts)).

The owner accepts or rejects it, then moves it along: preparing, ready, out for delivery, delivered. Each step calls one database function, which checks who is asking and whether that move is allowed from the current status ([order-status-rpc.sql](../samples/database/order-status-rpc.sql)). The customer's order page listens for those changes and updates by itself ([LiveRefresh.tsx](../samples/frontend/LiveRefresh.tsx)).

## Real-time, on real phones

Realtime connections drop: phones sleep, switch networks or background the browser. So nothing relies on Realtime alone:

- **Realtime** delivers changes instantly when the connection is up.
- **A 60-second refresh** on the restaurant dashboard catches anything missed.
- **A refresh when the tab comes back into view** covers a phone that was asleep.
- **The "Reconnecting" notice** tells the owner when the live link is down.

Each change simply re-reads the page's data from the server (`router.refresh()`), rather than patching local state. It's a bit more traffic, but there is only ever one version of the truth: whatever the database says, filtered by the user's permissions.

## Built for slow connections

The customers are on Nigerian mobile networks, so:
- **Photos** are resized and re-encoded in the browser before upload, with no library ([imageCompress.ts](../samples/frontend/imageCompress.ts)), so customers download small images later.
- **Fonts** are self-hosted and trimmed to the weights in use, and text shows in the phone's own font until they arrive.
- **Pages** are server-rendered and show loading skeletons while data arrives.

## Money

All money is integer **kobo** (₦1 = 100 kobo), from the database through the edge functions to the browser. Only one function turns kobo into a "₦5,600" string for display ([money.ts](../samples/frontend/money.ts)). Rounding happens exactly once, in one tested place ([pricing.test.ts](../samples/backend/pricing.test.ts)).
