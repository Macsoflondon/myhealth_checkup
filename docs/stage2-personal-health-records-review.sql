-- REVIEW DRAFT ONLY: not an applied migration and not launch approval.
-- Intended migration name after review:
-- 20261129004000_enable_stage2_personal_health_records.sql
-- Claude must reconcile this against the live schema and test on a disposable DB.
-- Do not place in the deployment migration chain until the prerequisites below pass.
-- The session approval guard is an operator acknowledgement, NOT member consent.
-- A separate reviewed implementation must enforce versioned, purpose-specific
-- consent on every health-data write, including privileged server writes.

begin;

do $approval$
begin
  if current_setting('mhc.stage2_launch_review_approved', true) is distinct from 'true' then
    raise exception 'Stage 2 activation blocked: governance, consent enforcement and acceptance tests require review.';
  end if;
end;
$approval$;

-- Narrow member access even where a legacy permissive staff policy exists.
-- A restrictive policy intersects rather than replaces existing permissions.
-- Service-role access bypasses RLS and needs independent server consent checks.
do $ownership$
declare
  target_table text;
begin
  foreach target_table in array array[
    'uploaded_test_results', 'biomarker_readings', 'user_health_data',
    'user_health_scores', 'health_queries', 'test_results', 'health_profiles'
  ] loop
    execute format('alter table public.%I enable row level security', target_table);
    execute format(
      'create policy stage2_member_owner_boundary on public.%I as restrictive for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      target_table
    );
    -- Preserve existing permitted writes; do not enable arbitrary score edits
    -- or grant new update permissions on clinician-controlled results.
    execute format('grant select, insert, delete on public.%I to authenticated', target_table);
    execute format('revoke all on public.%I from anon', target_table);
  end loop;
end;
$ownership$;

-- Legacy test_results has no member-delete policy. Other member-owned
-- tables already have a permissive owner policy for deletion.
create policy stage2_member_delete_test_results
on public.test_results for delete to authenticated
using (user_id = (select auth.uid()));

-- Source evidence ownership follows health_profiles, not a nonexistent user_id.
alter table public.source_documents enable row level security;
grant select, insert, delete on public.source_documents to authenticated;
revoke all on public.source_documents from anon;
create policy stage2_member_document_boundary
on public.source_documents as restrictive for all to authenticated
using (
  exists (select 1 from public.health_profiles hp
          where hp.id = source_documents.health_profile_id
            and hp.user_id = (select auth.uid()))
)
with check (
  uploaded_by = (select auth.uid())
  and storage_bucket = 'test-results'
  and (storage.foldername(storage_path))[1] = (select auth.uid())::text
  and exists (select 1 from public.health_profiles hp
              where hp.id = source_documents.health_profile_id
                and hp.user_id = (select auth.uid()))
);
create policy stage2_member_delete_source_documents
on public.source_documents for delete to authenticated
using (
  exists (select 1 from public.health_profiles hp
          where hp.id = source_documents.health_profile_id
            and hp.user_id = (select auth.uid()))
);

-- Keep the existing per-user storage policies and private bucket settings.
-- This boundary cannot grant access to other buckets or somebody else's files.
create policy stage2_member_result_file_boundary
on storage.objects as restrictive for all to authenticated
using (
  bucket_id <> 'test-results'
  or (storage.foldername(name))[1] = (select auth.uid())::text
)
with check (
  bucket_id <> 'test-results'
  or (storage.foldername(name))[1] = (select auth.uid())::text
);

-- Enable last. Keep every Stage 1 trigger and restrictive storage policy:
-- they already call this setting, so disabling it restores the write gate.
create or replace function public.personal_health_records_enabled()
returns boolean
language sql
immutable
set search_path = ''
as $function$
  select true
$function$;

comment on function public.personal_health_records_enabled() is
  'Stage 2 activation requires reviewed governance, enforced member consent and verified ownership controls; disable this setting to restore the Stage 1 write gate.';

commit;

-- Emergency rollback (review/apply separately; do not delete members' records):
-- begin;
-- create or replace function public.personal_health_records_enabled()
-- returns boolean language sql immutable set search_path = ''
-- as $function$ select false $function$;
-- commit;
-- Retain the tighter ownership boundaries on rollback and disable matching
-- site/Edge flags. Full privilege/policy rollback needs a pre-apply snapshot.