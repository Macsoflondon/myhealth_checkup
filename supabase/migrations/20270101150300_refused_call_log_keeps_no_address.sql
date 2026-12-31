-- protected_call_log keeps a keyed hash of the caller's network, never an
-- address, and the burst alert names the network by that hash.
-- (Fix pass of 31/12/2026: LEAD-23.)
--
-- Why: _shared/audit.ts wrote the caller's address into ip_address for the
-- functions that pass it a request (gsc-resubmit-sitemap, admin-recovery, and
-- from this release a refused call to os-plugins).
-- The platform's rule is that no visitor address is stored. From this release
-- the function writes the keyed hash the rate limiter uses (HMAC-SHA-256 of
-- the address, or of the /64 of an IPv6 one, under the service key): 64 hex
-- characters, the same for every call from one network, and no way back to
-- the address.
--
-- Read on 31/12/2026: 2,133 rows, 101 with an address (7 distinct), none of
-- them a hash, 14 refused calls in all, the oldest row from 01/10/2026.
--
-- What changes:
--   1. sanitize_protected_call_log() (before insert or update) keeps
--      ip_address only when it is 64 lower-case hex characters. Anything else
--      is stored as null. So a function deployed before this release, or a
--      later one that forgets the rule, cannot store an address. Before, it
--      only cut the text to 64 characters.
--   2. detect_protected_call_abuse() (after insert) counts refused calls from
--      one account or one network as before: equal hashes are one network.
--      Its alert is keyed "network:<first 12 characters>" in place of
--      "ip:<address>", and says "5 refused calls in 15 minutes from one
--      network (reference 3fa9c2d4e1b0), the last to os-plugins".
--   Both bodies are otherwise the live ones, byte for byte.
--
-- Who reads the column, and what each shows after this:
--   - detect_protected_call_abuse(): above.
--   - unified_audit_log (the Audit console and the Logs section): the hash in
--     the address column. Pages published after this release show
--     "Network 3fa9c2d4e1b0" for it.
--   - soc-cluster and SOC watch: an incident for refused calls is named by
--     "network:<12 characters>".
--   - public.soc_signal_counts(): names the entity the same way.
--
-- Live data: no row is changed. The 101 addresses already stored stay until
-- the daily retention job removes their rows at 90 days, the last of them
-- about 90 days after this release. To remove them at once, with the owner's
-- yes:
--   update public.protected_call_log set ip_address = null
--    where ip_address is not null and ip_address !~ '^[0-9a-f]{64}$';
-- (the trigger lets that update through: it writes null.)
--
-- Undo: run both definitions again from 20260515093408 and 20260515093548.

create or replace function public.sanitize_protected_call_log()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
DECLARE
  txt text;
BEGIN
  -- Redact details jsonb by serialising, scrubbing, and reparsing
  IF NEW.details IS NOT NULL THEN
    txt := NEW.details::text;
    txt := regexp_replace(txt, '(?i)(bearer\s+)[A-Za-z0-9._\-]+', '\1[REDACTED]', 'g');
    txt := regexp_replace(txt, '(?i)("?(api[_-]?key|authorization|token|password|secret|cookie|set-cookie|x-api-key)"?\s*[:=]\s*")[^"\\]+(")', '\1[REDACTED]\3', 'g');
    txt := regexp_replace(txt, '(?i)(eyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{5,})', '[REDACTED_JWT]', 'g');
    txt := regexp_replace(txt, 'sk-[A-Za-z0-9]{20,}', '[REDACTED_KEY]', 'g');
    -- Cap serialised size at 8KB
    IF length(txt) > 8192 THEN
      txt := substring(txt FROM 1 FOR 8192);
      -- Fallback to a safe jsonb when truncation broke JSON
      BEGIN
        NEW.details := txt::jsonb;
      EXCEPTION WHEN others THEN
        NEW.details := jsonb_build_object('truncated', true, 'preview', substring(txt FROM 1 FOR 1024));
      END;
    ELSE
      BEGIN
        NEW.details := txt::jsonb;
      EXCEPTION WHEN others THEN
        NEW.details := jsonb_build_object('sanitized', true, 'preview', substring(txt FROM 1 FOR 1024));
      END;
    END IF;
  END IF;

  -- Redact user_agent (rarely sensitive but cap length + scrub bearer-style strings)
  IF NEW.user_agent IS NOT NULL THEN
    NEW.user_agent := regexp_replace(NEW.user_agent, '(?i)(bearer\s+)[A-Za-z0-9._\-]+', '\1[REDACTED]', 'g');
    IF length(NEW.user_agent) > 512 THEN
      NEW.user_agent := substring(NEW.user_agent FROM 1 FOR 512);
    END IF;
  END IF;

  -- The address column holds a keyed hash of the caller's network (64 hex
  -- characters, written by _shared/audit.ts) or nothing. Anything else is an
  -- address, or text nobody checked, and is not kept. A row written before
  -- 01/01/2027 keeps what it holds until its 90 days are up.
  IF NEW.ip_address IS NOT NULL AND NEW.ip_address !~ '^[0-9a-f]{64}$'
     AND (TG_OP = 'INSERT' OR NEW.ip_address IS DISTINCT FROM OLD.ip_address) THEN
    NEW.ip_address := NULL;
  END IF;

  RETURN NEW;
END;
$function$;

create or replace function public.detect_protected_call_abuse()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $function$
DECLARE
  denied_count integer;
  recent_alert boolean;
  alert_key    text;
BEGIN
  IF NEW.status IS DISTINCT FROM 'denied' THEN
    RETURN NEW;
  END IF;

  -- Count denied calls in the last 15 min from the same caller_id OR ip_address.
  SELECT COUNT(*) INTO denied_count
  FROM public.protected_call_log
  WHERE status = 'denied'
    AND created_at > now() - INTERVAL '15 minutes'
    AND (
      (NEW.caller_id IS NOT NULL AND caller_id = NEW.caller_id)
      OR (NEW.ip_address IS NOT NULL AND ip_address = NEW.ip_address)
    );

  IF denied_count < 5 THEN
    RETURN NEW;
  END IF;

  -- The address is a keyed hash of the caller's network. Its first twelve
  -- characters name the network: enough to tell two apart, and no address.
  alert_key := COALESCE(
    'user:' || NEW.caller_id::text,
    'network:' || left(NEW.ip_address, 12),
    'unknown');

  -- Suppress duplicate alerts: only one per caller/ip per hour.
  SELECT EXISTS (
    SELECT 1 FROM public.scraper_alerts
    WHERE alert_type = 'denied_call_burst'
      AND provider_id = alert_key
      AND created_at > now() - INTERVAL '1 hour'
  ) INTO recent_alert;

  IF recent_alert THEN
    RETURN NEW;
  END IF;

  INSERT INTO public.scraper_alerts (
    provider_id, alert_type, severity, message, current_count, expected_min
  ) VALUES (
    alert_key,
    'denied_call_burst',
    CASE WHEN denied_count >= 20 THEN 'critical' ELSE 'warning' END,
    format('%s refused calls in 15 minutes from %s, the last to %s',
           denied_count,
           CASE
             WHEN NEW.caller_id IS NOT NULL THEN 'account ' || NEW.caller_id::text
             ELSE 'one network (reference ' || left(NEW.ip_address, 12) || ')'
           END,
           NEW.function_name),
    denied_count,
    5
  );

  RETURN NEW;
END;
$function$;
