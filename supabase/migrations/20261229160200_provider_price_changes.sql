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
--   change. It is called only for a row whose price really changed, and a
--   failure in it never stops a sync.
--   Admins with a two-step sign-in can read it. Nobody else can.
--
--   The backfill copies, once, the price changes provider_test_history already
--   holds: 31 on 29 December 2026 (Medichecks 16, Lola Health 9, Clinilabs 5,
--   Randox 1). A day's snapshots count as one change, from the price before
--   the day to the price at its end. One Randox test (Food Sensitivity Test,
--   no longer listed) went 209, 178, 209, 178, 209, 178 within 12 minutes on
--   4 September 2026 while two versions of its sync ran in turn: that is one
--   change, not five. These are changes of the listed price. Eleven of them
--   (Clinilabs on 21 September, Lola Health on 14 October) fall on days the
--   sync itself changed which price it reads, so the provider may not have
--   changed anything on those days.
--
-- ORDER
--   The history is read (6 to 8 seconds on live) before the table is tied to
--   provider_tests. Tying it, and creating the trigger, lock provider_tests
--   against writes until the migration ends. Done first, a sync writing at
--   that moment would wait through the whole read, and its calls give up
--   after 8 seconds.
--
-- ROLLBACK
--   drop trigger if exists provider_tests_record_price_change on public.provider_tests;
--   drop function if exists public.record_provider_price_change();
--   drop table if exists public.provider_price_changes;

create table if not exists public.provider_price_changes (
  id bigint generated always as identity primary key,
  provider_test_id uuid not null,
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

-- Runs once: a second run finds the table already filled.
insert into public.provider_price_changes
  (provider_test_id, provider_id, test_name, old_price, new_price, changed_at)
select d.provider_test_id, d.provider_id, d.test_name, d.old_price, d.new_price, d.changed_at
from (
  select c.provider_test_id,
    (array_agg(c.provider_id order by c.snapshot_at desc))[1] as provider_id,
    (array_agg(c.test_name order by c.snapshot_at desc))[1] as test_name,
    -- The price before the day, or the day's first when the history starts here.
    (array_agg(coalesce(c.previous, c.price) order by c.snapshot_at))[1] as old_price,
    (array_agg(c.price order by c.snapshot_at desc))[1] as new_price,
    max(c.snapshot_at) filter (where c.previous <> c.price) as changed_at
  from (
    select s.provider_test_id, s.provider_id, s.test_name, s.price, s.snapshot_at,
      (s.snapshot_at at time zone 'Europe/London')::date as day,
      lag(s.price) over (partition by s.provider_test_id order by s.snapshot_at) as previous
    from public.provider_test_history s
    where s.provider_test_id is not null and s.price is not null
  ) c
  group by c.provider_test_id, c.day
) d
where d.old_price <> d.new_price
  and exists (select 1 from public.provider_tests t where t.id = d.provider_test_id)
  and not exists (select 1 from public.provider_price_changes);

-- A change belongs to a test, and goes when the test's row is deleted.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.provider_price_changes'::regclass
      and conname = 'provider_price_changes_provider_test_id_fkey'
  ) then
    alter table public.provider_price_changes
      add constraint provider_price_changes_provider_test_id_fkey
      foreign key (provider_test_id) references public.provider_tests (id) on delete cascade;
  end if;
end $$;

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
