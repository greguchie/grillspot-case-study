-- Excerpt from GrillSpot (private repo). Trimmed for this case study.
--
-- Found in a security review: lock admin-only restaurant columns.
--
-- WHY: RLS lets an owner UPDATE their own restaurant row (that's how the
-- dashboard saves opening hours, photo, phone, etc.). But RLS works on whole
-- rows, not columns, so an owner calling the API directly (not through our
-- website) could also change columns only an admin should touch:
--   * is_active → list their store without approval
--   * owner_id  → hand the store to another account
--   * slug      → break every shared link to the store
-- The dashboard never edits these, so nothing legitimate breaks. Admins
-- (and trusted connections with no user JWT, e.g. the SQL editor) still can.

create or replace function public.protect_restaurant_admin_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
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
  return new;
end;
$$;

create trigger restaurants_protect_admin_columns
  before update on public.restaurants
  for each row execute function public.protect_restaurant_admin_columns();
