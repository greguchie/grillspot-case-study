-- Excerpt from GrillSpot (private repo). Trimmed for this case study.
--
-- Row Level Security (RLS): Postgres itself decides which rows each signed-in
-- user may see, so the web app and a future iOS app can query the database
-- directly and still only ever get their own data. Every table has RLS on;
-- this excerpt shows four of the policies.
--
-- Helpers used below (defined elsewhere, both `security definer`):
--   public.is_admin()            → true if the current user is an admin
--   public.owns_restaurant(id)   → true if the current user owns that restaurant
--   auth.uid()                   → the signed-in user's id (from their JWT)

alter table public.restaurants enable row level security;
alter table public.orders enable row level security;

-- ---------- restaurants ----------
-- Anyone (even signed out) can browse listed restaurants. Owners also see
-- their own unlisted restaurant, so they can set it up before going live.
create policy "restaurants_select_active_or_own_or_admin"
  on public.restaurants for select
  to anon, authenticated
  using (is_active or public.owns_restaurant(id) or public.is_admin());

-- ---------- orders ----------
-- Deliberately no insert/update policy at all: rows are only ever written
-- by the create-order edge function (service role, bypasses RLS) and the
-- update_order_status() function (security definer, does its own permission
-- and transition checks). A client can never INSERT or UPDATE this table
-- directly.

-- A customer sees only their own orders.
create policy "orders_select_own_customer"
  on public.orders for select
  to authenticated
  using (customer_id = auth.uid());

-- A restaurant owner sees only orders for their restaurant that were
-- actually PAID. An unpaid order that was later cancelled must stay
-- invisible, or the owner would see a stranger's address and phone for an
-- order that never happened.
create policy "orders_select_own_restaurant"
  on public.orders for select
  to authenticated
  using (
    public.owns_restaurant(restaurant_id)
    and payment_status in ('paid', 'refunded')
  );

-- Admins see everything.
create policy "orders_select_admin"
  on public.orders for select
  to authenticated
  using (public.is_admin());
