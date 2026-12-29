-- get_biomarker_validation_issues(): list every active test with a gap.
--
-- WHY
--   The function returned only tests with a stated biomarker count above zero,
--   so a test with no list and no count never showed. On 29 December 2026 the
--   Biomarker validation tab listed 23 tests. The view biomarker_data_quality,
--   which reads the same rows, finds 46: 21 with no list, 13 whose list and
--   count disagree, 2 whose only entry is the placeholder "1 Biomarker" and 10
--   with names the biomarker library does not know.
--
-- WHAT
--   Same name, arguments, columns, grants and admin check (has_role answers
--   false for an admin without a two-step sign-in). The rows and the issue
--   names now come from the view: no_list, placeholder_label, count_mismatch,
--   unresolved_labels. The view itself is locked and is not touched.
--
-- ROLLBACK
--   Re-run the definition in 20260729180853_5974a405-afe3-4a1a-82cd-60091cc7669a.sql.

create or replace function public.get_biomarker_validation_issues()
returns table(
  id uuid, provider_id text, test_name text, category text,
  biomarker_count integer, biomarkers_list jsonb, url text,
  scraped_at timestamp with time zone, updated_at timestamp with time zone,
  issue text
)
language plpgsql
stable
set search_path to 'public'
as $function$
begin
  if public.has_role(auth.uid(), 'admin'::public.app_role) is distinct from true then
    raise exception 'Admin access required' using errcode = '42501';
  end if;

  return query
  select
    pt.id,
    pt.provider_id,
    pt.test_name,
    pt.category,
    pt.biomarker_count,
    case when jsonb_typeof(pt.biomarkers_list) = 'array' then pt.biomarkers_list end,
    pt.url,
    pt.scraped_at,
    pt.updated_at,
    q.issue
  from public.biomarker_data_quality q
  join public.provider_tests pt on pt.id = q.provider_test_id
  where q.issue <> 'ok'
  order by pt.provider_id, pt.test_name;
end;
$function$;

revoke execute on function public.get_biomarker_validation_issues() from public, anon;
grant execute on function public.get_biomarker_validation_issues() to authenticated, service_role;
