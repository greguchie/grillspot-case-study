-- Excerpt from GrillSpot (private repo). Trimmed for this case study.
--
-- Auto-cancel orders that were never paid.
--
-- An order starts as `pending_payment` when the customer taps "Pay". If
-- they close the Paystack popup and never come back, it would sit there
-- forever. This cancels any `pending_payment` order older than 30 minutes.
--
-- WHY a scheduled job in the database (pg_cron) and not "check-on-read":
-- check-on-read means every place that reads orders (website, iOS app,
-- restaurant dashboard, admin panel, reports) must remember to treat old
-- pending orders as cancelled. One forgotten place = a ghost order. A job
-- inside Postgres fixes the data itself, once, for every client. It runs
-- every 5 minutes, so an unpaid order is cancelled 30–35 minutes after it
-- was created.
--
-- If a payment for an auto-cancelled order still succeeds later (customer
-- was slow in the popup), the payment handler revives it to `paid`
-- (see decidePayment() in samples/backend/apply-payment.ts).

create extension if not exists pg_cron;

create or replace function public.cancel_stale_pending_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.orders
  set status = 'cancelled'
  where status = 'pending_payment'
    and payment_status = 'pending'
    and created_at < now() - interval '30 minutes';
  -- A trigger records each change in the order's status history
  -- (with no user attached, i.e. "the system").
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Only the database itself (the cron job, running as postgres) may call it.
revoke all on function public.cancel_stale_pending_orders() from public, anon, authenticated;

-- (Re)create the schedule. Unschedule first so re-running this file
-- doesn't add a duplicate job.
select cron.unschedule(jobid)
from cron.job
where jobname = 'cancel-stale-pending-orders';

select cron.schedule(
  'cancel-stale-pending-orders',
  '*/5 * * * *',
  $$select public.cancel_stale_pending_orders()$$
);
