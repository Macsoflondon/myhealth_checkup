-- Newsletter sign-up needs a confirmation from the mailbox (double opt-in).
--
-- What was wrong: newsletter-subscribe stored a typed address as active at
-- once, so anyone could subscribe someone else. A person who had unsubscribed
-- and signed up again was told "you're subscribed" and stayed unsubscribed.
-- No email carried a link to unsubscribe.
--
-- What changes:
--  1. newsletter_subscribers gains confirm_token_hash, confirm_expires_at,
--     confirmed_at and unsubscribe_token. A sign-up is stored as pending with
--     the SHA-256 of a random token; the token itself exists only in the
--     email. The status default becomes pending, and a check holds the status
--     to pending, active or unsubscribed. confirm_requests_since and
--     confirm_requests_count hold how many sign-ups named the address in the
--     last 24 hours. previous_confirm_token_hash and
--     previous_confirm_expires_at hold the one link the newest sign-up
--     replaced, so it can be put back when the new email was refused.
--  2. Four functions, for the service role only, hold the rules in one place:
--       newsletter_request_confirmation  a sign-up: a new address is stored
--           pending; an address already there keeps its status and gets the
--           new token. Returns the address's unsubscribe token for the email,
--           and the hash and end of the link it replaced.
--       newsletter_restore_confirmation  the email with the new token was
--           refused: the link it replaced works again, until its own end.
--       newsletter_confirm               the link in the email: makes the
--           address active, once, before the token runs out.
--       newsletter_unsubscribe           the unsubscribe link: for good,
--           until the person signs up and confirms again.
--     A sign-up never changes a status, so an opt-out stays in force until
--     the mailbox owner confirms, and the answer to a sign-up cannot tell a
--     caller whether an address is subscribed.
--  3. One address can be named in five sign-ups in 24 hours, whoever asks and
--     whatever its status, so it gets at most five confirmation emails a day.
--     The sixth sign-up is refused and changes nothing. Otherwise anyone
--     could have us email a person who never asked, or who unsubscribed, as
--     often as the hourly limits allow (72 times a day).
--
-- The link that was replaced. Only confirm_token_hash ever confirms, so one
-- address has at most one working link at any moment.
--   - It comes back only when the email for every link after it was refused.
--   - It keeps its own end. Once that has passed it does not come back.
--   - A third sign-up keeps the second link and drops the first.
--   - Confirming or unsubscribing clears both.
--   - Two sign-ups at once are safe in any order: each call takes the row's
--     lock, and each sign-up tells the restore which link it replaced. Three
--     at once, all refused, can lose the link: the person signs up again.
--   - With nothing to put back the new token stays, so a pending row always
--     has an end and is deleted in time (20270101160200).
--
-- Live rows (30/12/2026): 2, both active, both lower case, none unsubscribed.
-- They stay active. Each gets its own unsubscribe token. confirmed_at stays
-- empty for them: they signed up before confirmation existed.
--
-- Undo:
--   drop function public.newsletter_request_confirmation(text, text, text, timestamptz);
--   drop function public.newsletter_restore_confirmation(text, text, timestamptz);
--   drop function public.newsletter_confirm(text, inet, text);
--   drop function public.newsletter_unsubscribe(uuid);
--   delete from public.newsletter_subscribers where status = 'pending';
--   alter table public.newsletter_subscribers
--     drop constraint newsletter_subscribers_status_check,
--     drop constraint newsletter_subscribers_confirm_token_check,
--     drop constraint newsletter_subscribers_previous_token_check,
--     alter column status set default 'active',
--     drop column confirm_token_hash, drop column confirm_expires_at,
--     drop column confirmed_at, drop column unsubscribe_token,
--     drop column confirm_requests_since, drop column confirm_requests_count,
--     drop column previous_confirm_token_hash, drop column previous_confirm_expires_at;
-- Tests: scripts/sql-tests/run-email-forms.sh

alter table public.newsletter_subscribers
  add column if not exists confirm_token_hash text,
  add column if not exists confirm_expires_at timestamptz,
  add column if not exists confirmed_at timestamptz,
  -- A new value for every row, the two that exist included.
  add column if not exists unsubscribe_token uuid not null default gen_random_uuid(),
  add column if not exists confirm_requests_since timestamptz,
  add column if not exists confirm_requests_count integer not null default 0,
  add column if not exists previous_confirm_token_hash text,
  add column if not exists previous_confirm_expires_at timestamptz;

-- A row written without a status must never count as a subscriber.
alter table public.newsletter_subscribers alter column status set default 'pending';

do $$
begin
  if not exists (select 1 from pg_constraint c
                 where c.conrelid = 'public.newsletter_subscribers'::regclass
                   and c.conname = 'newsletter_subscribers_status_check') then
    alter table public.newsletter_subscribers
      add constraint newsletter_subscribers_status_check
      check (status in ('pending', 'active', 'unsubscribed'));
  end if;
  if not exists (select 1 from pg_constraint c
                 where c.conrelid = 'public.newsletter_subscribers'::regclass
                   and c.conname = 'newsletter_subscribers_confirm_token_check') then
    alter table public.newsletter_subscribers
      add constraint newsletter_subscribers_confirm_token_check
      check ((confirm_token_hash is null) = (confirm_expires_at is null)
             and (confirm_token_hash is null or confirm_token_hash ~ '^[0-9a-f]{64}$'));
  end if;
  if not exists (select 1 from pg_constraint c
                 where c.conrelid = 'public.newsletter_subscribers'::regclass
                   and c.conname = 'newsletter_subscribers_previous_token_check') then
    alter table public.newsletter_subscribers
      add constraint newsletter_subscribers_previous_token_check
      check ((previous_confirm_token_hash is null) = (previous_confirm_expires_at is null)
             and (previous_confirm_token_hash is null or previous_confirm_token_hash ~ '^[0-9a-f]{64}$'));
  end if;
end $$;

create unique index if not exists newsletter_subscribers_confirm_token_key
  on public.newsletter_subscribers (confirm_token_hash)
  where confirm_token_hash is not null;
create unique index if not exists newsletter_subscribers_unsubscribe_token_key
  on public.newsletter_subscribers (unsubscribe_token);

comment on column public.newsletter_subscribers.status is
  'pending (asked, not confirmed from the mailbox), active or unsubscribed. Only active addresses are emailed the newsletter.';
comment on column public.newsletter_subscribers.confirm_token_hash is
  'SHA-256 of the token in the newest confirmation email. The token itself is never stored. Null once used.';
comment on column public.newsletter_subscribers.previous_confirm_token_hash is
  'SHA-256 of the token the newest sign-up replaced. It confirms nothing: newsletter_restore_confirmation() puts it back when the newer email was refused.';
comment on column public.newsletter_subscribers.previous_confirm_expires_at is
  'When that replaced link runs out. Its own end, never extended.';
comment on column public.newsletter_subscribers.confirmed_at is
  'When the link in the confirmation email was last followed. Null for addresses that signed up before 31/12/2026.';
comment on column public.newsletter_subscribers.unsubscribe_token is
  'The token in the unsubscribe link of every email to this address.';
comment on column public.newsletter_subscribers.confirm_requests_count is
  'Sign-ups naming this address since confirm_requests_since. Five in 24 hours is the limit.';
comment on column public.newsletter_subscribers.consent_ip is
  'The address the consent came from: the sign-up before 31/12/2026, the confirmation since.';

-- A sign-up. Returns one row: the unsubscribe token for the email, and the
-- hash and end of the link this sign-up replaced (null when there was none
-- that still worked). Returns no row when the address has had its five
-- sign-ups in the last 24 hours: nothing changes then, and no email must go. The status of an address already in the table
-- is left alone, whatever it is.
create or replace function public.newsletter_request_confirmation(
  p_email text, p_source text, p_token_hash text, p_expires_at timestamptz)
returns table (unsubscribe uuid, replaced_hash text, replaced_end timestamptz)
language plpgsql
set search_path to ''
as $function$
declare
  v_email constant text := lower(btrim(p_email));
begin
  if v_email is null or char_length(v_email) > 254
     or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' then
    raise exception 'A valid email address is required' using errcode = '22023';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'The token hash must be 64 hexadecimal characters' using errcode = '22023';
  end if;
  if p_expires_at is null or p_expires_at <= now() then
    raise exception 'The token must end in the future' using errcode = '22023';
  end if;

  return query
  insert into public.newsletter_subscribers as s
    (email, source, status, confirm_token_hash, confirm_expires_at,
     confirm_requests_since, confirm_requests_count)
  values (v_email, coalesce(nullif(left(btrim(p_source), 64), ''), 'footer'),
          'pending', p_token_hash, p_expires_at, now(), 1)
  on conflict (email) do update
    set confirm_token_hash = excluded.confirm_token_hash,
        confirm_expires_at = excluded.confirm_expires_at,
        -- The one link this replaces, while it still works.
        previous_confirm_token_hash = case
          when s.confirm_expires_at > now() then s.confirm_token_hash end,
        previous_confirm_expires_at = case
          when s.confirm_expires_at > now() then s.confirm_expires_at end,
        -- The count starts again 24 hours after its first sign-up.
        confirm_requests_since = case
          when s.confirm_requests_since > now() - interval '24 hours'
          then s.confirm_requests_since else now() end,
        confirm_requests_count = case
          when s.confirm_requests_since > now() - interval '24 hours'
          then s.confirm_requests_count + 1 else 1 end
    -- The sixth in 24 hours changes nothing, so the newest link still works.
    where s.confirm_requests_count < 5
       or s.confirm_requests_since is null
       or s.confirm_requests_since <= now() - interval '24 hours'
  returning s.unsubscribe_token, s.previous_confirm_token_hash, s.previous_confirm_expires_at;
end;
$function$;

-- The email carrying p_token_hash was refused, so nobody holds that link. The
-- link it replaced works again until its own end. p_replaced_hash and
-- p_replaced_end are what that sign-up was given back. True when a link was
-- put back. With nothing to put back, nothing changes.
create or replace function public.newsletter_restore_confirmation(
  p_token_hash text, p_replaced_hash text, p_replaced_end timestamptz)
returns boolean
language plpgsql
set search_path to ''
as $function$
declare
  v_done boolean;
begin
  if p_token_hash is null then
    return false;
  end if;
  -- A later sign-up already replaced the refused link and would put it back.
  -- It must put back the link before it instead.
  update public.newsletter_subscribers s
     set previous_confirm_token_hash = case when p_replaced_end > now() then p_replaced_hash end,
         previous_confirm_expires_at = case when p_replaced_end > now() and p_replaced_hash is not null
                                            then p_replaced_end end
   where s.previous_confirm_token_hash = p_token_hash;

  update public.newsletter_subscribers s
     set confirm_token_hash = coalesce(s.previous_confirm_token_hash, p_replaced_hash),
         confirm_expires_at = case when s.previous_confirm_token_hash is null
                                   then p_replaced_end else s.previous_confirm_expires_at end,
         previous_confirm_token_hash = null,
         previous_confirm_expires_at = null
   where s.confirm_token_hash = p_token_hash
     and coalesce(s.previous_confirm_token_hash, p_replaced_hash) is not null
     and case when s.previous_confirm_token_hash is null
              then p_replaced_end else s.previous_confirm_expires_at end > now()
  returning true into v_done;
  return coalesce(v_done, false);
end;
$function$;

-- The link in the confirmation email. True when it made the address active.
-- A token works once, and only before it runs out.
create or replace function public.newsletter_confirm(
  p_token_hash text, p_consent_ip inet, p_consent_user_agent text)
returns boolean
language plpgsql
set search_path to ''
as $function$
declare
  v_done boolean;
begin
  update public.newsletter_subscribers s
     set status = 'active',
         confirmed_at = now(),
         -- Someone already active keeps the day they first subscribed.
         subscribed_at = case when s.status = 'active' then s.subscribed_at else now() end,
         unsubscribed_at = null,
         consent_ip = p_consent_ip,
         consent_user_agent = left(p_consent_user_agent, 512),
         confirm_token_hash = null,
         confirm_expires_at = null,
         previous_confirm_token_hash = null,
         previous_confirm_expires_at = null
   where s.confirm_token_hash = p_token_hash
     and s.confirm_expires_at > now()
  returning true into v_done;
  return coalesce(v_done, false);
end;
$function$;

-- The unsubscribe link. True when the token belongs to an address. A second
-- press changes nothing and is still true.
create or replace function public.newsletter_unsubscribe(p_token uuid)
returns boolean
language plpgsql
set search_path to ''
as $function$
declare
  v_done boolean;
begin
  update public.newsletter_subscribers s
     set status = 'unsubscribed',
         unsubscribed_at = case when s.status = 'unsubscribed'
                                then coalesce(s.unsubscribed_at, now()) else now() end,
         -- A confirmation link sent before this must not undo it.
         confirm_token_hash = null,
         confirm_expires_at = null,
         previous_confirm_token_hash = null,
         previous_confirm_expires_at = null
   where s.unsubscribe_token = p_token
  returning true into v_done;
  return coalesce(v_done, false);
end;
$function$;

comment on function public.newsletter_request_confirmation(text, text, text, timestamptz) is
  'Newsletter sign-up: stores a new address as pending, or gives an address already there a new confirmation token without changing its status. Also returns the link it replaced. No row, and no change, for the sixth sign-up naming one address in 24 hours. Service role only.';
comment on function public.newsletter_restore_confirmation(text, text, timestamptz) is
  'After a refused confirmation email: the link that sign-up replaced works again until its own end. Service role only.';
comment on function public.newsletter_confirm(text, inet, text) is
  'Makes the address holding this confirmation token active. Once, before the token runs out. Service role only.';
comment on function public.newsletter_unsubscribe(uuid) is
  'Unsubscribes the address holding this unsubscribe token. Service role only.';

revoke all on function public.newsletter_request_confirmation(text, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.newsletter_restore_confirmation(text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.newsletter_confirm(text, inet, text) from public, anon, authenticated;
revoke all on function public.newsletter_unsubscribe(uuid) from public, anon, authenticated;
grant execute on function public.newsletter_request_confirmation(text, text, text, timestamptz) to service_role;
grant execute on function public.newsletter_restore_confirmation(text, text, timestamptz) to service_role;
grant execute on function public.newsletter_confirm(text, inet, text) to service_role;
grant execute on function public.newsletter_unsubscribe(uuid) to service_role;
