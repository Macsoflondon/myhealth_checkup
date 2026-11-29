-- My Health Record, migration A1: test-account gate.
--
-- WHY
--   public.personal_health_records_enabled() is the Stage 1 gate. The
--   stage1_block_personal_health_records triggers and the restrictive
--   "Stage 1: no new/changed test result files" storage policies all call it.
--   It was IMMUTABLE and returned false, so nobody, including the owner, could
--   test the record before launch. It now reads a private settings row, still
--   false, and a private list of named test accounts. Only those accounts pass
--   the gate until the launch migration (A10) sets the global flag.
--
--   The function changes from IMMUTABLE to STABLE so the planner never folds a
--   cached result. SECURITY DEFINER lets storage and table policies read the
--   private tables without exposing them. Signature and return type unchanged,
--   so the triggers and storage policies keep working as they are.
--
-- GOVERNANCE
--   My Health Record governance pack and build brief, approved by the owner on
--   29 November 2026 (migrations A1 to A8).
--
-- ROLLBACK
--   create or replace function public.personal_health_records_enabled()
--     returns boolean language sql immutable set search_path to '' as $$ select false $$;
--   drop table private.phr_test_users; drop table private.phr_settings;

create table if not exists private.phr_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into private.phr_settings (id, enabled)
values (true, false)
on conflict (id) do nothing;

create table if not exists private.phr_test_users (
  user_id uuid primary key references auth.users (id) on delete cascade,
  note text,
  added_at timestamptz not null default now()
);

alter table private.phr_settings enable row level security;
alter table private.phr_test_users enable row level security;

revoke all on table private.phr_settings from public, anon, authenticated;
revoke all on table private.phr_test_users from public, anon, authenticated;
grant all on table private.phr_settings to service_role;
grant all on table private.phr_test_users to service_role;

create or replace function public.personal_health_records_enabled()
returns boolean
language sql
stable
security definer
set search_path to ''
as $$
  select coalesce((select s.enabled from private.phr_settings s where s.id), false)
      or exists (
        select 1 from private.phr_test_users t
        where t.user_id = (select auth.uid())
      );
$$;

comment on function public.personal_health_records_enabled() is
  'Stage 1 gate for personal health records. True when the global flag in private.phr_settings is on, or the caller is listed in private.phr_test_users. Migration A1, 29 Nov 2026.';
