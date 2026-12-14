# Security

How GrillSpot keeps data private and payments honest. The short version: **assume anyone can call the API directly, without the website**, and make the backend enforce every rule. The code below is excerpted from [samples/](../samples/README.md).

## 1. Who can see what: Row Level Security

Supabase lets the web app (and later the iOS app) query Postgres directly. That's only safe because Postgres itself filters every query by who is asking. This is **Row Level Security (RLS)**. It's on for every table, and no table is left open.

Some of the policies on orders:

```sql
-- A customer sees only their own orders.
create policy "orders_select_own_customer"
  on public.orders for select
  to authenticated
  using (customer_id = auth.uid());

-- A restaurant owner sees only orders for their restaurant that were
-- actually PAID.
create policy "orders_select_own_restaurant"
  on public.orders for select
  to authenticated
  using (
    public.owns_restaurant(restaurant_id)
    and payment_status in ('paid', 'refunded')
  );
```

The "paid" condition came from a real bug. An earlier version hid only `pending_payment` orders from owners. But when an unpaid order was auto-cancelled, it became visible, so the owner could see a stranger's address and phone number for an order that never happened. The rule now looks at payment status instead.

**Orders have no insert or update policy at all.** Clients can only *read* them. Orders are created by an edge function and changed by a database function that does its own checks (section 3).

Full excerpt: [rls-policies-excerpt.sql](../samples/database/rls-policies-excerpt.sql)

## 2. What RLS can't do: column protection

RLS decides which **rows** you can touch, not which **columns**. Restaurant owners must be able to update their own restaurant row; that's how the dashboard saves opening hours and photos. But that also meant an owner calling the API directly could change columns only an admin should control.

A security review caught this. The fix is a trigger that runs before every update and refuses changes to admin-only columns unless the caller is an admin:

```sql
if auth.uid() is not null and not public.is_admin() then
  if new.is_active is distinct from old.is_active then
    raise exception 'Only an admin can change is_active';
  end if;
  if new.owner_id is distinct from old.owner_id then
    raise exception 'Only an admin can change owner_id';
  end if;
  if new.slug is distinct from old.slug then
    raise exception 'Only an admin can change slug';
  end if;
end if;
```

The same pattern stops users from changing their own role (for example, making themselves an admin).

Full excerpt: [column-protection-trigger.sql](../samples/database/column-protection-trigger.sql)

## 3. Who can change what: a state machine in the database

Order status changes go through one function, `update_order_status`. It checks **who** is asking and **which** move they want:

```sql
if public.is_admin() then
  null; -- admins can make any transition
elsif public.owns_restaurant(v_order.restaurant_id) then
  if (v_order.status, p_new_status) not in (
    ('paid', 'accepted'), ('paid', 'rejected'),
    ('accepted', 'preparing'),
    ('preparing', 'ready'),
    ('ready', 'out_for_delivery'),
    ('out_for_delivery', 'delivered')
  ) then
    raise exception 'invalid_transition';
  end if;
elsif v_order.customer_id = auth.uid() then
  if not (v_order.status = 'pending_payment' and p_new_status = 'cancelled') then
    raise exception 'invalid_transition';
  end if;
else
  raise exception 'not_allowed';
end if;
```

A restaurant can't skip from "paid" to "delivered", and a customer can't cancel an order the kitchen is already cooking. Because the rule is in the database, the iOS app gets it for free.

Full excerpt: [order-status-rpc.sql](../samples/database/order-status-rpc.sql)

## 4. Never trust the client with prices

The browser sends **item IDs and quantities only**. The `create-order` edge function reads current prices from the database and calculates the total itself, in integer kobo ([pricing.ts](../samples/backend/pricing.ts)). Changing a price in the browser's developer tools changes nothing that is charged.

## 5. Payments: is this webhook really from Paystack?

When a payment succeeds, Paystack calls our webhook. Anyone could send a fake "payment succeeded" request to that URL, so the first thing the webhook does is check the signature: an HMAC SHA-512 of the **raw** request body, keyed with a secret only Paystack and the server know.

```ts
export async function verifyXPaystackSignature(rawBody, header, secretKey) {
  if (!header || !secretKey) return false;
  const given = header.trim().toLowerCase();
  if (!HEX_128.test(given)) return false;
  return timingSafeEqual(await hmacSha512Hex(secretKey, rawBody), given);
}
```

Details that matter:
- **Raw body, not parsed JSON.** Re-serialising the JSON can change spacing and break the signature.
- **Constant-time comparison.** A normal `===` stops at the first wrong character, and the time it takes can leak how much of a forged signature was right.
- **Replay window.** For Paystack's newer signature header, events more than 5 minutes old (or new) are rejected, so a captured request can't be re-sent later.

These are unit-tested against Node's own crypto, including tampered bodies, wrong keys and replays.

Full excerpts: [paystack-signature.ts](../samples/backend/paystack-signature.ts) · [paystack-signature.test.ts](../samples/backend/paystack-signature.test.ts)

## 6. Payments: right amount, exactly once

A valid signature isn't the end. Before marking an order paid, the server checks:

```ts
if (order.payment_status === "paid") return "already_paid";
if (order.payment_status !== "pending" && order.payment_status !== "failed") {
  return "not_payable";
}
if (charge.currency !== "NGN" || charge.amount !== order.total_kobo) return "amount_mismatch";
```

Then the update itself is guarded, so it only matches an order that isn't paid yet:

```ts
.update({ status: "paid", payment_status: "paid", paid_at: ... })
.eq("id", order.id)
.in("payment_status", ["pending", "failed"]) // the idempotency guard
```

The webhook and the browser's "verify payment" call can arrive at the same moment. With this guard, exactly one of them changes the order and the other sees it's already paid. Paystack resending the same webhook is harmless too.

Full excerpt: [apply-payment.ts](../samples/backend/apply-payment.ts)

## 7. Sign-in

- **Email and password**, through Supabase Auth.
- **"Continue with Google"**, using Supabase Auth's OAuth flow with PKCE. Part of the login secret is kept in a cookie on our own site, so a stolen redirect link alone can't complete someone else's login.
- **Safe redirects after login.** The "where to go next" value can come from a link anyone could write. Only paths on this site are accepted; anything that a browser would resolve to another site is replaced with the home page. This stops the real login page being used to hand people over to a fake one.

## 8. Secrets

- Only **public** keys reach the browser: the Supabase anon key (safe because of RLS) and Paystack's public key.
- Secret keys live only in Supabase's function secrets, never in the web app or the repository.
- The repository is scanned with `gitleaks` for accidentally committed secrets.
