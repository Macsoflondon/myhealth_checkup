-- Stand-ins for the parts of the platform and catalogue the category migrations touch, with the
-- trigger functions as production had them on 28/12/2026. Used by run-categories.sh only.
do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
do $$ begin create role service_role nologin bypassrls; exception when duplicate_object then null; end $$;
grant usage on schema public to anon, authenticated, service_role;
-- What a table or function of production starts with (pg_default_acl, 01/01/2027).
-- Without it, a migration that forgets to close a new one passes here.
alter default privileges in schema public grant select, references, trigger, truncate on tables to anon;
alter default privileges in schema public grant all on tables to authenticated, service_role;
alter default privileges in schema public grant execute on functions to authenticated, service_role;
alter default privileges in schema public revoke execute on functions from public;

create schema auth;
grant usage on schema auth to anon, authenticated, service_role;
create function auth.jwt() returns jsonb language sql stable as
  $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
create type public.app_role as enum ('admin', 'moderator', 'user');
-- The test session is an admin unless test.admin is off. As on production, the admin role also
-- needs a two-step session.
create function public.has_role(_user_id uuid, _role public.app_role) returns boolean language sql stable as
  $$ select _user_id is not null and coalesce(current_setting('test.admin', true), 'on') = 'on'
       and (auth.jwt() ->> 'aal') is not distinct from 'aal2' $$;
grant execute on function auth.jwt(), auth.uid(), public.has_role(uuid, public.app_role)
  to anon, authenticated, service_role;

create function public.update_updated_at_column() returns trigger language plpgsql as
  $$ begin new.updated_at := now(); return new; end $$;

create table public.provider_tests (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  provider_test_id text,
  test_name text not null,
  category text,
  source_section text,
  source_section_label text,
  canonical_category text,
  category_ids uuid[] not null default '{}',
  url text,
  is_active boolean not null default true,
  is_addon boolean default false,
  price numeric,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, provider_test_id)
);
create unique index provider_tests_unique_active on public.provider_tests (provider_id, test_name) where is_active;
create table public.provider_metadata (slug text unique, provider_name text not null);
insert into public.provider_metadata values ('randox', 'Randox Health'), ('clinilabs', 'Clinilabs');
create table public.provider_section_category_map (
  id uuid primary key default gen_random_uuid(),
  provider_id text not null,
  source_section text not null,
  canonical_category text not null,
  needs_review boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (provider_id, source_section)
);
create table public.product_change_log (
  id uuid primary key default gen_random_uuid(),
  provider_test_id text not null,
  provider_id text not null,
  change_type text not null,
  old_value jsonb,
  new_value jsonb,
  changed_by text default 'scraper',
  scrape_run_id text,
  created_at timestamptz not null default now()
);
create table public.admin_activity_log (
  id uuid primary key default gen_random_uuid(),
  admin_user_id uuid,
  action text not null,
  resource_type text not null,
  resource_id text,
  resource_name text,
  old_value jsonb,
  new_value jsonb,
  success boolean,
  created_at timestamptz not null default now()
);
create table public.categories (
  id uuid primary key default gen_random_uuid(), slug text not null unique, name text not null
);
create table public.category_aliases (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.categories (id), alias text not null, match_type text not null
);
create table public.category_test_mapping (
  category_id uuid not null references public.categories (id) on delete cascade,
  provider_test_id uuid not null references public.provider_tests (id) on delete cascade,
  source text not null default 'manual',
  confidence numeric not null default 1.0,
  created_at timestamptz not null default now(),
  primary key (category_id, provider_test_id)
);

-- Function bodies as production had them before *_category_rules_applied.
CREATE FUNCTION public.resolve_categories_for_text(_text text) RETURNS uuid[] LANGUAGE plpgsql STABLE SET search_path TO 'public' AS $function$
DECLARE
  result uuid[] := '{}'::uuid[];
  lower_text text;
BEGIN
  IF _text IS NULL OR _text = '' THEN RETURN result; END IF;
  lower_text := lower(_text);
  SELECT COALESCE(array_agg(DISTINCT category_id), '{}'::uuid[]) INTO result
  FROM public.category_aliases
  WHERE (match_type = 'exact'    AND lower(alias) = lower_text)
     OR (match_type = 'contains' AND lower_text LIKE '%' || lower(alias) || '%')
     OR (match_type = 'regex'    AND lower_text ~ alias);
  RETURN result;
END;
$function$;
CREATE FUNCTION public.resolve_canonical_category(_provider_id text, _source_section text) RETURNS text LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  result text;
  norm text;
BEGIN
  IF _source_section IS NULL OR _source_section = '' THEN RETURN NULL; END IF;
  norm := regexp_replace(lower(_source_section), '[^a-z0-9-]+', '-', 'g');
  norm := regexp_replace(norm, '^-+|-+$', '', 'g');
  IF norm = '' THEN RETURN NULL; END IF;
  SELECT canonical_category INTO result FROM public.provider_section_category_map
  WHERE provider_id = _provider_id AND source_section = norm LIMIT 1;
  RETURN result;
END;
$function$;
CREATE FUNCTION public.provider_tests_autoset_canonical() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
BEGIN
  IF NEW.canonical_category IS NULL OR NEW.canonical_category = '' THEN
    IF NEW.source_section IS NOT NULL AND NEW.source_section <> '' THEN
      NEW.canonical_category := public.resolve_canonical_category(NEW.provider_id, NEW.source_section);
    END IF;
    IF (NEW.canonical_category IS NULL OR NEW.canonical_category = '')
       AND NEW.category IS NOT NULL AND NEW.category <> '' THEN
      NEW.canonical_category := public.resolve_canonical_category(NEW.provider_id, NEW.category);
    END IF;
  END IF;
  RETURN NEW;
END;
$function$;
CREATE FUNCTION public.provider_tests_autoclassify() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  resolved_ids uuid[];
BEGIN
  IF NEW.is_active IS DISTINCT FROM true THEN RETURN NEW; END IF;
  resolved_ids := public.resolve_categories_for_text(lower(concat_ws(' | ', NEW.test_name,
    COALESCE(NEW.category, ''), COALESCE(NEW.source_section, ''), COALESCE(NEW.canonical_category, ''))));
  IF array_length(resolved_ids, 1) IS NULL THEN
    SELECT ARRAY[id] INTO resolved_ids FROM public.categories WHERE slug = 'general-health';
  END IF;
  INSERT INTO public.category_test_mapping (category_id, provider_test_id, source, confidence)
  SELECT cat_id, NEW.id, 'crawl', 0.7 FROM unnest(resolved_ids) AS cat_id ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$function$;
CREATE FUNCTION public.provider_tests_autoclassify_upd() RETURNS trigger LANGUAGE plpgsql AS
  $$ BEGIN RETURN NEW; END $$; -- replaced by *_category_rules_applied
CREATE FUNCTION public.sync_provider_test_categories() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE
  target_id uuid;
BEGIN
  target_id := COALESCE(NEW.provider_test_id, OLD.provider_test_id);
  UPDATE public.provider_tests SET category_ids = COALESCE((
    SELECT array_agg(DISTINCT category_id) FROM public.category_test_mapping WHERE provider_test_id = target_id
  ), '{}'::uuid[]) WHERE id = target_id;
  RETURN COALESCE(NEW, OLD);
END;
$function$;

CREATE TRIGGER category_test_mapping_sync AFTER INSERT OR DELETE OR UPDATE ON public.category_test_mapping FOR EACH ROW EXECUTE FUNCTION public.sync_provider_test_categories();
CREATE TRIGGER provider_tests_autoclassify_trg AFTER INSERT ON public.provider_tests FOR EACH ROW EXECUTE FUNCTION public.provider_tests_autoclassify();
CREATE TRIGGER provider_tests_autoclassify_upd_trg AFTER UPDATE ON public.provider_tests FOR EACH ROW EXECUTE FUNCTION public.provider_tests_autoclassify_upd();
CREATE TRIGGER trg_provider_tests_autoset_canonical BEFORE INSERT OR UPDATE ON public.provider_tests FOR EACH ROW EXECUTE FUNCTION public.provider_tests_autoset_canonical();
CREATE TRIGGER trg_provider_section_category_map_updated BEFORE UPDATE ON public.provider_section_category_map FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE TRIGGER update_provider_tests_updated_at BEFORE UPDATE ON public.provider_tests FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
