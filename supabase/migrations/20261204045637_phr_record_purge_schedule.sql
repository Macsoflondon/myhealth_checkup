-- My Health Record, migration A6b: schedule the file purge worker.
--
-- WHY
--   A6 queues every uploaded file for removal when a user deletes a report,
--   deletes the record or withdraws storage consent. The daily retention job
--   completes rows with no file, but rows with a file waited for the
--   record-purge edge function, which did not exist, so file-backed deletions
--   never finished and the 30-day deletion commitment could not be met.
--   record-purge (supabase/functions/record-purge) was deployed on
--   4 December 2026 before this ran. It removes each file from the
--   test-results bucket, then calls record_purge_complete(). It checks the
--   service role key, so it is called through call_edge_with_service_role.
--   Hourly runs at minute 41 keep each run small; a failed removal is retried
--   the next hour.
--
-- ROLLBACK
--   select cron.unschedule('record-purge-hourly');

select cron.schedule(
  'record-purge-hourly',
  '41 * * * *',
  $cron$
    select public.call_edge_with_service_role(
      'https://clvuioagsgfadynuvodj.supabase.co/functions/v1/record-purge',
      '{}'::jsonb
    );
  $cron$
);
