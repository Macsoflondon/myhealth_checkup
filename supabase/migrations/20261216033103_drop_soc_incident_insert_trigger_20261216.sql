-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
-- soc-cluster now emails soc_incident_opened itself when it creates a critical or high incident.
-- The insert trigger sent the same alert a second time, so remove it and its function.
drop trigger if exists soc_incidents_notify on public.soc_incidents;
drop function if exists public.notify_soc_incident_created();
