-- Taking a junk label out of a biomarker list no longer changes the number of
-- biomarkers the provider advertises (edge-sync-21).
--
-- What changes: public.strip_biomarker_junk(), the trigger that takes page
-- labels out of provider_tests.biomarkers_list. It set biomarker_count to the
-- length of the cleaned list whenever it removed a label. The syncs keep the
-- number a provider states. The count now follows the list only when it was the
-- length of the list as sent, or was empty. The names keep the order they came in.
--
-- On live data: no row changes when this runs. The trigger acts on later writes
-- of a list.
--
-- Undo: run the function text of 20260831120156 again.
create or replace function public.strip_biomarker_junk()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
declare
  v_clean jsonb;
begin
  if new.biomarkers_list is null or jsonb_typeof(new.biomarkers_list) <> 'array' then
    return new;
  end if;

  -- In the order it was sent. Without it a plan that reads the labels first
  -- gives the names back in another order, which would count as a changed list.
  select coalesce(jsonb_agg(elem order by place), '[]'::jsonb)
    into v_clean
  from jsonb_array_elements(new.biomarkers_list) with ordinality as listed(elem, place)
  where not exists (
    select 1 from public.known_scrape_junk_labels j
    where j.label = trim(both '"' from elem::text)
  )
  and trim(both '"' from elem::text) !~ '^#{1,6}\s'
  and trim(both '"' from elem::text) not ilike '%is blocked%'
  and trim(both '"' from elem::text) !~ '^Dr [A-Z][a-z]+ [A-Z][a-z]+ .*(Clinician|Director)$'
  -- "Results in 4 working days (estimated)" / "Results estimated in 8 working days" etc
  and trim(both '"' from elem::text) !~* '^Results (in|estimated in) \d+ working days';

  if v_clean is distinct from new.biomarkers_list then
    if new.biomarker_count is null
       or new.biomarker_count = jsonb_array_length(new.biomarkers_list) then
      new.biomarker_count := jsonb_array_length(v_clean);
    end if;
    new.biomarkers_list := v_clean;
  end if;

  return new;
end;
$function$;
