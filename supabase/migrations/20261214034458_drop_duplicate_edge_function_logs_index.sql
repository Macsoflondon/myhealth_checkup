-- PARITY FILE: applied directly to production on the date in the version number.
-- This file records it so the repository matches the live database. It was not executed from here.
-- Count checks inside it reflect production at the time it ran.
-- Identical to idx_edge_function_logs_created_at, which carries the traffic.
drop index if exists public.edge_function_logs_created_at_idx;
