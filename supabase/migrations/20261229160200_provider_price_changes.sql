-- provider_price_changes: one row each time a listed test's price changes.
--
-- WHY
--   Crux Control had nowhere to see a price change. provider_test_history
--   copies whole rows on every sync, and only the Medichecks, Clinilabs and
--   Lola syncs write to it: 227,838 rows on 29 December 2026 that hold 35
--   price changes between them. The other six providers' changes were lost.
--
-- WHAT
--   A small table that only the trigger below writes. The trigger fires on
--   provider_tests, so it covers every provider and every way a price can
--   change, and a failure in it never stops a sync. The backfill copies the
--   price changes provider_test_history already holds, once.
--   Admins with a two-step sign-in can read it. Nobody else can.
--
-- ROLLBACK
--   drop trigger if exists provider_tests_record_price_change on public.provider_tests;
--   drop function if exists public.record_provider_price_change();
--   drop table if exists public.provider_price_changes;

create table if not exists public.provider_price_changes (
  id bigint generated always as identity primary key,
  provider_test_id uuid not null references public.provider_tests (id) on delete cascade,
  provider_id text not null,
  test_name text not null,
  old_price numeric not null,
  new_price numeric not null,
  changed_at timestamp with time zone not null default now()
);
comment on table public.provider_price_changes is
  'One row each time provider_tests.price changes, written by a trigger. Read on Crux Control, Provider monitoring.';
create index if not exists provider_price_changes_changed_at_idx
  on public.provider_price_changes (changed_at desc);
create index if not exists provider_price_changes_test_idx
  on public.provider_price_changes (provider_test_id, changed_at desc);

alter table public.provider_price_changes enable row level security;
revoke all on table public.provider_price_changes from public, anon, authenticated;
grant select on table public.provider_price_changes to authenticated;
grant all on table public.provider_price_changes to service_role;

drop policy if exists "Admins read price changes" on public.provider_price_changes;
create policy "Admins read price changes"
  on public.provider_price_changes for select to authenticated
  using ((select public.has_role((select auth.uid()), 'admin'::public.app_role)));
drop policy if exists provider_price_changes_read_requires_mfa on public.provider_price_changes;
create policy provider_price_changes_read_requires_mfa
  on public.provider_price_changes as restrictive for select to authenticated
  using (((select auth.jwt()) ->> 'aal') = 'aal2');

create or replace function public.record_provider_price_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
begin
  insert into public.provider_price_changes
    (provider_test_id, provider_id, test_name, old_price, new_price)
  values (new.id, new.provider_id, new.test_name, old.price, new.price);
  return null;
exception when others then
  -- A price must reach the site even when it cannot be recorded here.
  raise warning 'provider_price_changes: %', sqlerrm;
  return null;
end;
$function$;
revoke execute on function public.record_provider_price_change() from public, anon, authenticated;

drop trigger if exists provider_tests_record_price_change on public.provider_tests;
create trigger provider_tests_record_price_change
  after update of price on public.provider_tests
  for each row
  when (old.price is not null and new.price is not null and old.price <> new.price)
  execute function public.record_provider_price_change();

-- Runs once: a second run finds the table already filled.
insert into public.provider_price_changes
  (provider_test_id, provider_id, test_name, old_price, new_price, changed_at)
select h.provider_test_id, h.provider_id, h.test_name, h.previous, h.price, h.snapshot_at
from (
  select s.provider_test_id, s.provider_id, s.test_name, s.price, s.snapshot_at,
    lag(s.price) over (partition by s.provider_test_id order by s.snapshot_at) as previous
  from public.provider_test_history s
  where s.provider_test_id is not null and s.price is not null
) h
where h.previous is not null
  and h.previous <> h.price
  and exists (select 1 from public.provider_tests t where t.id = h.provider_test_id)
  and not exists (select 1 from public.provider_price_changes);
