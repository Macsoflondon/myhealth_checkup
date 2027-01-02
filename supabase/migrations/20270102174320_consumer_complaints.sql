-- Complaints and feedback are stored, and Crux Control lists them.
--
-- What was wrong: submit-complaint stored nothing. One email to
-- support@myhealthcheckup.co.uk was the only record of a complaint. When the
-- email service refused that email, nobody at the company received the
-- complaint and nothing held a copy to recover it from. Consent was checked
-- and recorded nowhere. Live check on 30/12/2026: no table held complaints
-- (information_schema.tables had no row like '%complaint%').
--
-- What changes:
--  1. public.consumer_complaints holds each submission. The function writes
--     the row first, then sends the two emails and stamps what was accepted:
--     notified_at (the email to our support mailbox) and acknowledged_at (the
--     copy of the reference to the person). Row level security is on, with no
--     policy and no grant to anon or authenticated: only the function's
--     service role writes it, and only the function below reads it.
--  2. public.admin_consumer_complaints(limit) is the one read path, for an
--     admin with two-step sign-in. Each call writes one row to
--     admin_activity_log (the change log) with how many complaints were
--     listed, and never their content. It marks the complaints it returned as
--     seen (first_seen_at), so the health check can tell a complaint nobody
--     has been told about from one an admin has read.
--  3. One audit_retention_policy row: complaints are deleted 24 months after
--     receipt by apply_audit_retention(), the scheduled job that applies
--     every row of that table. /complaints and /privacy-policy promised no
--     period before; /complaints now states this one. 731 days, so a record
--     is never deleted short of 24 calendar months.
--
-- Message text can hold health details the person typed. It is never logged
-- and never leaves this table except to the support mailbox and the admin
-- list.
--
-- Live rows changed: one row added to audit_retention_policy. The table
-- starts empty.
--
-- Undo:
--   drop function public.admin_consumer_complaints(integer);
--   delete from public.audit_retention_policy where source = 'consumer_complaints';
--   drop table public.consumer_complaints;
-- Tests: scripts/sql-tests/run-email-forms.sh

create table if not exists public.consumer_complaints (
  id uuid primary key default gen_random_uuid(),
  reference text not null,
  category text not null,
  name text not null,
  email text not null,
  provider_name text,
  order_ref text,
  message text not null,
  consent_given_at timestamptz not null,
  notified_at timestamptz,
  acknowledged_at timestamptz,
  first_seen_at timestamptz,
  created_at timestamptz not null default now(),
  constraint consumer_complaints_reference_key unique (reference),
  constraint consumer_complaints_category_check check (category in (
    'complaint', 'feedback', 'data_protection', 'ranking_dispute', 'accessibility', 'other')),
  -- The same limits the function applies before it writes.
  constraint consumer_complaints_length_check check (
    char_length(reference) between 1 and 40
    and char_length(name) between 1 and 120
    and char_length(email) between 3 and 254
    and char_length(provider_name) <= 160
    and char_length(order_ref) <= 64
    and char_length(message) between 20 and 5000)
);
create index if not exists consumer_complaints_created_idx
  on public.consumer_complaints (created_at desc);
-- What the health check and the admin list look for first.
create index if not exists consumer_complaints_untold_idx
  on public.consumer_complaints (created_at)
  where notified_at is null and first_seen_at is null;

comment on table public.consumer_complaints is
  'Complaints and feedback sent from /complaints, written by submit-complaint before any email. Personal data, and the message can hold health details: read only through admin_consumer_complaints().';
comment on column public.consumer_complaints.reference is
  'The reference shown to the person, for example MHC-MYAI5QL4-2MAJ.';
comment on column public.consumer_complaints.consent_given_at is
  'When the person ticked the consent box and sent the form.';
comment on column public.consumer_complaints.notified_at is
  'When the email service accepted the email to the support mailbox. Null: that email did not go.';
comment on column public.consumer_complaints.acknowledged_at is
  'When the email service accepted the acknowledgement to the person. Null: none was sent, so the reply must come from a person.';
comment on column public.consumer_complaints.first_seen_at is
  'When an admin first had this complaint listed in Crux Control.';

alter table public.consumer_complaints enable row level security;
revoke all on public.consumer_complaints from public, anon, authenticated, service_role;
grant select, insert, update on public.consumer_complaints to service_role;

-- Deleted with the other dated records by apply_audit_retention().
insert into public.audit_retention_policy (source, time_column, retention_days, notes)
select 'consumer_complaints', 'created_at', 731,
  'Complaints and feedback: 24 months from receipt, as /complaints states'
where not exists (
  select 1 from public.audit_retention_policy where source = 'consumer_complaints');

-- The admin list. Complaints nobody has been told about come first, so they
-- are never cut off by the limit; the rest follow, newest first.
create or replace function public.admin_consumer_complaints(p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_uid constant uuid := auth.uid();
  v_total bigint;
  v_not_notified bigint;
  v_not_acknowledged bigint;
  v_untold bigint;
  v_rows jsonb;
  v_listed integer;
  v_newly_seen integer;
begin
  if public.has_role(v_uid, 'admin') is distinct from true then
    raise exception 'Admin role required' using errcode = '42501';
  end if;
  if (auth.jwt() ->> 'aal') is distinct from 'aal2' then
    raise exception 'Two-step sign-in required' using errcode = '42501';
  end if;
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'Limit must be between 1 and 500' using errcode = '22023';
  end if;

  -- Counted over the whole table, before this view marks anything.
  select count(*),
         count(*) filter (where c.notified_at is null),
         count(*) filter (where c.acknowledged_at is null),
         count(*) filter (where c.notified_at is null and c.first_seen_at is null)
    into v_total, v_not_notified, v_not_acknowledged, v_untold
  from public.consumer_complaints c;

  with listed as (
    select c.*
    from public.consumer_complaints c
    order by (c.notified_at is null and c.first_seen_at is null) desc, c.created_at desc
    limit p_limit
  ), seen as (
    update public.consumer_complaints c
       set first_seen_at = now()
      from listed l
     where c.id = l.id and c.first_seen_at is null
    returning c.id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', l.id, 'reference', l.reference, 'category', l.category,
           'name', l.name, 'email', l.email, 'provider_name', l.provider_name,
           'order_ref', l.order_ref, 'message', l.message,
           'consent_given_at', l.consent_given_at, 'notified_at', l.notified_at,
           'acknowledged_at', l.acknowledged_at,
           -- As it was before this view: null means new to every admin.
           'first_seen_at', l.first_seen_at, 'created_at', l.created_at)
           order by (l.notified_at is null and l.first_seen_at is null) desc, l.created_at desc),
         '[]'::jsonb),
         count(*)::integer,
         (select count(*)::integer from seen)
    into v_rows, v_listed, v_newly_seen
  from listed l;

  -- The change log records that complaints were read, and how many: no name,
  -- address or message.
  insert into public.admin_activity_log
    (admin_user_id, action, resource_type, resource_name, new_value, success)
  values (v_uid, 'complaints_viewed', 'consumer_complaints', 'Complaints list',
    jsonb_build_object('listed', v_listed, 'total', v_total, 'first_seen_now', v_newly_seen), true);

  return jsonb_build_object(
    'total', v_total,
    'not_notified', v_not_notified,
    'not_acknowledged', v_not_acknowledged,
    'untold', v_untold,
    'rows', v_rows);
end;
$function$;

comment on function public.admin_consumer_complaints(integer) is
  'Complaints for Crux Control: admin role and two-step sign-in. Each call is written to admin_activity_log and marks the complaints it returns as seen.';
revoke all on function public.admin_consumer_complaints(integer) from public, anon;
grant execute on function public.admin_consumer_complaints(integer) to authenticated;
