-- Puts back the stored kit pictures that the popular tests job replaced.
--
-- Until 28/12/2026 scrape-popular-tests wrote the picture address it saw on a
-- provider's listing page over the copy the platform keeps in its own storage,
-- so 23 tests loaded pictures from provider sites (8 Medichecks, 7 Goodbody,
-- 8 London Medical Laboratory). The stored copies were never deleted. The job
-- no longer writes pictures.
--
-- Data only. Safe to run again, and a no-op on a copy without stored pictures.
update public.provider_tests t
set image_url =
  'https://clvuioagsgfadynuvodj.supabase.co/storage/v1/object/public/provider-test-images/'
  || o.name
from storage.objects o
where o.bucket_id = 'provider-test-images'
  and split_part(o.name, '/', 1) = t.provider_id
  and split_part(o.name, '/', 2) like t.id::text || '-box.%'
  and t.provider_id in ('medichecks', 'goodbody-clinic', 'london-medical-laboratory')
  and t.image_url like 'https://%'
  and t.image_url not like 'https://clvuioagsgfadynuvodj.supabase.co/%';
