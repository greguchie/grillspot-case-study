-- Excerpt from GrillSpot (private repo). Trimmed for this case study.
--
-- The order lifecycle as a state machine, enforced inside the database.
-- Apps call this function (an "RPC") instead of updating the orders table,
-- which clients are not allowed to write to at all. It checks WHO is asking
-- and WHICH status change they want:
--   * admins can make any change
--   * a restaurant owner can only move their order one step forward
--     (paid → accepted/rejected → preparing → ready → out for delivery →
--     delivered), and must give a reason when rejecting
--   * a customer can only cancel an order they haven't paid for yet
-- Kept in the database, not the website, so the iOS app gets the same rules
-- for free.

create or replace function public.update_order_status(
  p_order_id uuid,
  p_new_status public.order_status,
  p_reason text default null
)
returns public.orders
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order public.orders;
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  select * into v_order from public.orders where id = p_order_id;
  if not found then
    raise exception 'order_not_found';
  end if;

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
    if p_new_status = 'rejected' and v_reason is null then
      raise exception 'reason_required';
    end if;
  elsif v_order.customer_id = auth.uid() then
    if not (v_order.status = 'pending_payment' and p_new_status = 'cancelled') then
      raise exception 'invalid_transition';
    end if;
  else
    raise exception 'not_allowed';
  end if;

  if p_new_status = 'rejected' and char_length(coalesce(v_reason, '')) > 300 then
    raise exception 'reason_too_long';
  end if;

  update public.orders
  set
    status = p_new_status,
    rejection_reason = case when p_new_status = 'rejected' then v_reason else rejection_reason end
  where id = p_order_id
  returning * into v_order;

  return v_order;
end;
$$;
