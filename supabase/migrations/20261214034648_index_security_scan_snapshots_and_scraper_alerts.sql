-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
-- Latest-snapshot reads sorted all 10k rows (avg 520 ms over 10k calls).
create index if not exists security_scan_snapshots_scanned_at_idx
  on public.security_scan_snapshots (scanned_at desc);

-- Dashboard polls unacknowledged recent alerts (138k calls, all seq scans).
create index if not exists scraper_alerts_ack_created_idx
  on public.scraper_alerts (acknowledged, created_at desc);
