-- A label for clicks that did not come from one of our pages.
--
-- Anyone can call the public click endpoint. It stored whatever page the call
-- named, so invented pages counted as qualified clicks, and a different
-- invented page each time was never a page sweep. The endpoint now labels a
-- click 'offsite' when its page is not a page of the site, or when the browser
-- says the request came from another website. Like every label, it keeps the
-- click in the recorded total and out of qualified clicks.
--
-- Live data on 30/12/2026: 627 rows labelled bot, headless or nothing. This
-- only widens the check, so every row passes. No row is changed.
--
-- Undo: update the rows labelled 'offsite', then put back the check with
-- ('headless', 'bot', 'burst'). Redeploy the earlier endpoint first.

alter table public.affiliate_clicks
  drop constraint if exists affiliate_clicks_traffic_flag_chk;
alter table public.affiliate_clicks
  add constraint affiliate_clicks_traffic_flag_chk
  check (traffic_flag is null or traffic_flag in ('headless', 'bot', 'burst', 'offsite'));
