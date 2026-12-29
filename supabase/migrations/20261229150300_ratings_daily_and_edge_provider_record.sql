-- Ratings are refreshed daily through Trustpilot's official API, and EDGE has a
-- provider record.
--
-- 1. refresh-provider-ratings ran every three hours, read Trustpilot's web pages
-- (their robots.txt forbids that) and got 403 on every run since 09/11/2026.
-- The function now uses the official API, with a key the owner adds, and one run
-- covers all nine providers. Trustpilot asks for shown scores to be refreshed
-- every 24 hours, so the job runs once a day.
--
-- 2. provider_metadata and provider_ratings had no row for EDGE
-- (sports-blood-tests), so the public API named it "Sports Blood Tests" and gave
-- no website. Every value below was read on 29/12/2026 from EDGE's own privacy
-- policy, terms, how-it-works and labs pages, or is the owner's record of
-- 07/11/2026, and says so. Unknown values stay empty.
--
-- Live rows changed: 1 cron job (schedule), 1 row added to provider_metadata, 1
-- row without a rating added to provider_ratings.
-- Undo:
--   select cron.schedule('refresh-provider-ratings', '50 */3 * * *', command)
--     from cron.job where jobname = 'refresh-provider-ratings';
--   delete from public.provider_metadata where slug = 'sports-blood-tests';
--   delete from public.provider_ratings where provider_id = 'sports-blood-tests';

select cron.schedule(
  'refresh-provider-ratings',
  '50 2 * * *',
  $$select public.call_edge_with_service_role('https://clvuioagsgfadynuvodj.supabase.co/functions/v1/refresh-trustpilot-ratings', '{}'::jsonb);$$
);

insert into public.provider_metadata (provider_name, slug, website_url, accreditations, is_active, metadata)
select
  'EDGE',
  'sports-blood-tests',
  'https://www.sportsbloodtests.co.uk',
  array[
    'UKAS ISO 15189: EDGE states that every laboratory it works with holds it, and names none, so it has not been checked against the UKAS register',
    'CQC: partner clinics recorded as CQC-regulated by myhealth checkup on 07/11/2026, no registration number held'
  ],
  true,
  jsonb_build_object(
    'legal_name', 'Humankind Ventures Limited (trading as Edge)',
    'companies_house_number', '09082827',
    'registered_address', 'Basepoint Business Centre, Beaufort Park, Chepstow, NP16 5UH',
    'details_source', 'https://www.sportsbloodtests.co.uk/privacy-policy/, /terms/, /how-it-works/ and /our-service/labs-accuracy/, read 29/12/2026',
    'pending_from_operator', jsonb_build_array(
      'wholesale pricing', 'contract/commercial terms',
      'operational fields (posting fees, replacement policy, etc.)',
      'names of the laboratories and their UKAS numbers')
  )
where not exists (
  select 1 from public.provider_metadata
  where slug = 'sports-blood-tests' or provider_name = 'EDGE');

insert into public.provider_ratings (provider_id, source, last_status, last_error)
values ('sports-blood-tests', 'trustpilot', 'not_checked', 'No rating has been read for EDGE yet.')
on conflict (provider_id) do nothing;
