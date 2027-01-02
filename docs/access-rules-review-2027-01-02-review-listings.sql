-- Approved by the owner on 02/01/2027 as migration 20270102165200.
-- Final file: supabase/migrations/20270102165200_review_score_listings.sql.
--
-- Review scores: a score may be stored and shown only with the provider's own listing on the review
-- platform it names, and an admin can take one provider's score off the site after a report.
--
-- 1. New column listing_url. A score cannot be stored without it, and it must be an address of a
--    listing on the platform in source (the same addresses as REVIEW_PLATFORMS in
--    supabase/functions/_shared/review-scores.ts).
-- 2. New columns hidden_at and hidden_reason, set only by the admin action below.
-- 3. The four scores stored now have no listing, so they are removed. The next check stores again
--    each one whose page links to its listing: Lola Health 4.5 and GOODBODY 4.8 on 02/01/2027. The
--    pages of Medichecks and Clinilabs had no such link, so those two stay empty.
-- 4. The public read rule also asks for a listing and leaves out a score an admin removed. The 60
--    days stay.
-- 5. Two functions for Crux Control, each for an admin with two-step sign-in only:
--    admin_provider_scores() lists the nine rows; admin_set_provider_score_hidden() removes one
--    provider's score or puts it back, with a reason, and logs it in admin_activity_log.
-- The cron job, its schedule and every other table stay as they are.
--
-- Order: 1. deploy refresh-trustpilot-ratings (until step 2 it asks no provider and answers 503).
--        2. apply this. No score shows from here until the next check.
--        3. run the check once, or wait for minute 52 of the next sixth hour.
--        4. publish the site.
-- Tests: scripts/sql-tests/run-review-listings.sh. Rollback is at the bottom.

begin;

alter table public.provider_ratings
  add column listing_url text,
  add column hidden_at timestamptz,
  add column hidden_reason text;

update public.provider_ratings set
  is_provider_stated = false,
  source = null,
  source_url = null,
  rating = null,
  review_count = null,
  checked_at = null,
  last_status = 'not_checked',
  last_error = 'Waiting for the first check that looks for the link to the review listing.',
  updated_at = now()
where rating is not null;

alter table public.provider_ratings
  drop constraint provider_ratings_stated_check,
  add constraint provider_ratings_stated_check check (
    case when rating is null then not is_provider_stated and listing_url is null
    else is_provider_stated
      and rating between 1 and 5
      and source is not null
      and source_url is not null
      and listing_url is not null
      and checked_at is not null
      and (review_count is null or review_count > 0)
    end),
  add constraint provider_ratings_listing_check check (
    listing_url is null or coalesce(listing_url ~ case source
      when 'trustpilot' then '^https://([a-z]{2,3}\.)?trustpilot\.com/review/[^/]+$'
      when 'feefo' then '^https://(www\.)?feefo\.com/([a-z]{2}-[A-Z]{2}/)?reviews/[^/]+$'
      when 'google' then '^https://((www\.|maps\.)?google\.(com|co\.uk)/maps/place/[^/]+.*|maps\.app\.goo\.gl/[^/]+|g\.page/[^/]+.*)$'
    end, false)),
  add constraint provider_ratings_hidden_check check (
    (hidden_at is null) = (hidden_reason is null));

drop policy if exists "Public can read provider-stated ratings" on public.provider_ratings;
create policy "Public can read provider-stated ratings" on public.provider_ratings
  for select to anon, authenticated
  using (
    is_provider_stated
    and rating is not null
    and listing_url is not null
    and hidden_at is null
    and checked_at >= now() - interval '60 days'
  );

comment on table public.provider_ratings is
  'One row per provider: the overall review score the provider states on its own website, stored only when that page links to the provider''s own listing on the review platform. We do not open the listing or audit its reviews. Written by refresh-trustpilot-ratings (service role), which reads the provider''s page every six hours and never a review platform. hidden_at and hidden_reason are written only by admin_set_provider_score_hidden().';
comment on column public.provider_ratings.listing_url is
  'The provider''s own listing on the review platform, as linked beside the score on source_url.';
comment on column public.provider_ratings.hidden_at is
  'When an admin took this provider''s score off the site after a report. A check never changes it.';
comment on column public.provider_ratings.hidden_reason is
  'Why the score was taken off. No personal details of whoever reported it.';

create function public.admin_provider_scores()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public', 'pg_temp'
as $function$
begin
  if public.has_role(auth.uid(), 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'provider_id', r.provider_id,
      'source', r.source,
      'rating', r.rating,
      'listing_url', r.listing_url,
      'checked_at', r.checked_at,
      'last_attempt_at', r.last_attempt_at,
      'last_status', r.last_status,
      'last_error', r.last_error,
      'hidden_at', r.hidden_at,
      'hidden_reason', r.hidden_reason
    ) order by r.provider_id)
    from public.provider_ratings r), '[]'::jsonb);
end;
$function$;
comment on function public.admin_provider_scores() is
  'The review score row of every provider, for Crux Control. Admin with two-step sign-in only.';
revoke all on function public.admin_provider_scores() from public, anon;
grant execute on function public.admin_provider_scores() to authenticated;

create function public.admin_set_provider_score_hidden(p_provider_id text, p_hidden boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_uid uuid := auth.uid();
  v_reason text := btrim(coalesce(p_reason, ''));
  v_before public.provider_ratings%rowtype;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if p_hidden is null then
    raise exception 'Say whether to remove the score or put it back' using errcode = '22023';
  end if;
  if length(v_reason) not between 10 and 500 then
    raise exception 'Give a reason of 10 to 500 characters' using errcode = '22023';
  end if;
  select * into v_before from public.provider_ratings where provider_id = p_provider_id for update;
  if not found then
    raise exception 'Unknown provider: %', p_provider_id using errcode = '22023';
  end if;
  if (v_before.hidden_at is not null) = p_hidden then
    raise exception '%', case when p_hidden then 'This score is already removed'
      else 'This score is not removed' end using errcode = '22023';
  end if;

  update public.provider_ratings set
    hidden_at = case when p_hidden then now() end,
    hidden_reason = case when p_hidden then v_reason end,
    updated_at = now()
  where provider_id = p_provider_id;

  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_id, resource_name, old_value, new_value, success)
  values (
    v_uid,
    case when p_hidden then 'review_score_removed' else 'review_score_restored' end,
    'provider_rating', p_provider_id, p_provider_id,
    jsonb_build_object('hidden_at', v_before.hidden_at, 'hidden_reason', v_before.hidden_reason,
      'rating', v_before.rating, 'source', v_before.source),
    jsonb_build_object('hidden', p_hidden, 'reason', v_reason),
    true);
end;
$function$;
comment on function public.admin_set_provider_score_hidden(text, boolean, text) is
  'Takes one provider''s review score off the site, or puts it back. Admin with two-step sign-in only; each use is logged.';
revoke all on function public.admin_set_provider_score_hidden(text, boolean, text) from public, anon;
grant execute on function public.admin_set_provider_score_hidden(text, boolean, text) to authenticated;

commit;

-- Rollback (restores the columns, rules and comment of 02/01/2027). Deploy the earlier function and
-- publish the earlier site with it. The scores stored since stay, without their listings. A score an
-- admin had removed is cleared, but the earlier function would read and show it again.
-- begin;
-- drop function public.admin_set_provider_score_hidden(text, boolean, text);
-- drop function public.admin_provider_scores();
-- drop policy "Public can read provider-stated ratings" on public.provider_ratings;
-- alter table public.provider_ratings
--   drop constraint provider_ratings_hidden_check,
--   drop constraint provider_ratings_listing_check,
--   drop constraint provider_ratings_stated_check;
-- update public.provider_ratings set is_provider_stated = false, source = null, source_url = null,
--   rating = null, review_count = null, checked_at = null, updated_at = now()
--   where hidden_at is not null;
-- alter table public.provider_ratings
--   drop column hidden_reason,
--   drop column hidden_at,
--   drop column listing_url,
--   add constraint provider_ratings_stated_check check (
--     case when rating is null then not is_provider_stated
--     else is_provider_stated
--       and rating between 1 and 5
--       and source is not null
--       and source_url is not null
--       and checked_at is not null
--       and (review_count is null or review_count > 0)
--     end);
-- create policy "Public can read provider-stated ratings" on public.provider_ratings
--   for select to anon, authenticated
--   using (is_provider_stated and rating is not null and checked_at >= now() - interval '60 days');
-- comment on table public.provider_ratings is
--   'One row per provider: the overall review score the provider states on its own website, not verified by us. Written only by refresh-trustpilot-ratings (service role), which reads the provider''s page every six hours and never a review platform.';
-- commit;
