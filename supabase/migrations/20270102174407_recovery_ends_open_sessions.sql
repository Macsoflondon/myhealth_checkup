-- An admin recovery ends every session of the account, and the admin role ends
-- with the session that carried it.
--
-- Why: a recovery starts the account afresh, so nobody stays signed in through
-- it, and the admin role is good for as long as the sign-in is. The sign-in service's admin API has no call that ends the sessions of an account
-- by its id: its sign-out asks for the token of the session itself.
--
-- What it adds:
--   public.end_account_sessions(user id)   deletes the account's rows in
--     auth.sessions and answers how many. The refresh tokens and the record of
--     how each was signed in go with them (on delete cascade, read on live on
--     01/01/2027). The service role may call it and nobody else. Called by the
--     admin-recovery function.
--   private.has_role()   the body below is the one
--     has_role_answers_for_the_caller left, with one check added for the admin
--     role: the session named in the caller's token must still exist and be
--     the caller's. Signing out, or a recovery, ends the admin role at once.
--
-- A token with no session id is answered as before. Every token the sign-in
-- service gives a browser names its session, and a session that is renewed
-- keeps its row, so an admin who is signed in notices nothing.
--
-- LIVE DATA: none changed. On 01/01/2027 no refresh token was without a session.
--
-- Undo:
--   run the definition in has_role_answers_for_the_caller.sql again;
--   drop function public.end_account_sessions(uuid);
-- Tests: scripts/sql-tests/run-security-records.sh

create or replace function public.end_account_sessions(p_user_id uuid)
returns integer
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_ended integer;
begin
  if p_user_id is null then
    raise exception 'An account is required' using errcode = '22023';
  end if;
  delete from auth.sessions s where s.user_id = p_user_id;
  get diagnostics v_ended = row_count;
  return v_ended;
end;
$function$;

comment on function public.end_account_sessions(uuid) is
  'Signs one account out everywhere and answers how many sessions ended. For the admin-recovery function only.';

revoke all on function public.end_account_sessions(uuid) from public, anon, authenticated, service_role;
grant execute on function public.end_account_sessions(uuid) to service_role;

CREATE OR REPLACE FUNCTION private.has_role(_user_id uuid, _role app_role)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  _has boolean;
  _aal text;
  _caller uuid;
  _visitor boolean;
  _session uuid;
BEGIN
  -- A signed-in caller is answered about their own account only. The two-step
  -- level read below belongs to the caller, so it says nothing about anyone
  -- else. A visitor has no account, so is answered no about any.
  BEGIN
    _caller := auth.uid();
    _visitor := coalesce(auth.jwt() ->> 'role', '') = 'anon';
  EXCEPTION WHEN OTHERS THEN
    _caller := NULL;
    _visitor := false;
  END;
  IF (_caller IS NOT NULL OR _visitor) AND _user_id IS DISTINCT FROM _caller THEN
    RETURN false;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles
    WHERE user_id = _user_id
      AND role = _role
  ) INTO _has;

  IF NOT _has THEN
    RETURN false;
  END IF;

  -- A suspended or deleted account keeps no role.
  IF EXISTS (
    SELECT 1
    FROM public.user_profiles
    WHERE user_id = _user_id
      AND account_status <> 'active'
  ) THEN
    RETURN false;
  END IF;

  IF _role = 'admin'::public.app_role THEN
    BEGIN
      _aal := (auth.jwt() ->> 'aal');
    EXCEPTION WHEN OTHERS THEN
      _aal := NULL;
    END;
    IF _aal IS DISTINCT FROM 'aal2' THEN
      RETURN false;
    END IF;

    -- The sign-in itself must still be open: ending it deletes its row.
    IF nullif(auth.jwt() ->> 'session_id', '') IS NOT NULL THEN
      BEGIN
        _session := (auth.jwt() ->> 'session_id')::uuid;
      EXCEPTION WHEN invalid_text_representation THEN
        RETURN false;
      END;
      IF NOT EXISTS (
        SELECT 1 FROM auth.sessions s WHERE s.id = _session AND s.user_id = _user_id
      ) THEN
        RETURN false;
      END IF;
    END IF;
  END IF;

  RETURN true;
END;
$function$;
