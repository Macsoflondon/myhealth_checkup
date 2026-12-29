-- Saved providers: bring back the date a provider was saved.
--
-- The table was created with created_at (20251226153615). Production lost the
-- column outside a migration, and 20260927190000 recorded that state. The site
-- still orders a visitor's saved providers by created_at and prints "Saved
-- <date>" from it, so every read of the list answered an error and a signed-in
-- visitor never saw the providers they had saved.
--
-- The table holds no rows on live (checked 29/12/2026), so the default fills
-- nothing in. Additive only: no policy, grant or other column changes.

alter table public.saved_providers
  add column if not exists created_at timestamptz not null default now();

comment on column public.saved_providers.created_at is
  'When the visitor saved this provider. The site orders the saved list by it.';
