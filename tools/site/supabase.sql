-- Halftime prototype analytics in Supabase (project "Heramb Stylist proj"; everything lives in its own `halftime`
-- schema, so it never touches other tables in that project).
--
-- How it fits together
--   browser (site/assets/track.js) → Vercel /api/collect (adds IP + place) → public.halftime_ingest()   → halftime.events
--   /admin page → Vercel /api/admin (session cookie)                        → public.halftime_admin_*() → JSON views
-- The tables have row-level security on and no policies, and the schema isn't exposed, so the public (publishable)
-- key can't read or write them directly: only these functions can, and the admin ones need a signed-in session.
-- Re-runnable: everything is "if not exists" / "create or replace".

create schema if not exists halftime;
create extension if not exists pgcrypto with schema extensions;
revoke all on schema halftime from public, anon, authenticated;

create table if not exists halftime.events (
  id          bigint generated always as identity primary key,
  received_at timestamptz not null default now(),
  ip text, country text, region text, city text,
  visitor text not null, session text, name text,
  device text, os text, browser text, screen text, viewport text,
  event text not null, page text, state text, target text,
  x real, y real, scroll real, dwell integer, value text,
  client_time timestamptz, seq integer, ref text, extra jsonb,
  test boolean not null default false
);
create index if not exists events_time    on halftime.events (received_at desc);
create index if not exists events_visitor on halftime.events (visitor, received_at);
create index if not exists events_session on halftime.events (session, received_at);
create index if not exists events_event   on halftime.events (event, received_at);
create unique index if not exists events_session_seq on halftime.events (session, seq); -- one row per event, even if a batch is sent twice
-- 2026-12-01: person = a coded id for the Google login (an HMAC made by /api/collect from the signed-in cookie; the email
-- itself is never sent here), so one person's Mac app and browser line up. client = "mac 1.0 (12)", "web" or "pwa".
alter table halftime.events add column if not exists person text;
alter table halftime.events add column if not exists client text;
create index if not exists events_person on halftime.events (person, received_at);

create table if not exists halftime.admins (
  username text primary key, pass_hash text not null, created_at timestamptz not null default now()
);
create table if not exists halftime.admin_sessions (
  token_hash text primary key, username text not null references halftime.admins on delete cascade,
  created_at timestamptz not null default now(), expires_at timestamptz not null, ip text
);
create table if not exists halftime.login_attempts (
  id bigint generated always as identity primary key, ip text, username text, ok boolean not null, at timestamptz not null default now()
);
create index if not exists login_attempts_ip on halftime.login_attempts (ip, at desc);

alter table halftime.events         enable row level security;
alter table halftime.admins         enable row level security;
alter table halftime.admin_sessions enable row level security;
alter table halftime.login_attempts enable row level security;

-- ---------------------------------------------------------------- helpers
create or replace function halftime._ts(t text) returns timestamptz language plpgsql stable as $$
begin return t::timestamptz; exception when others then return null; end $$;

-- A number too big for the columns it feeds (real, integer) counts as missing, so one odd event can't make a cast
-- fail and take a whole batch or an admin view down with it.
create or replace function halftime._num(v jsonb) returns real language sql immutable as $$
  select case when jsonb_typeof(v) = 'number' and abs((v #>> '{}')::numeric) < 2000000000 then (v #>> '{}')::real
              when jsonb_typeof(v) = 'string' and (v #>> '{}') ~ '^-?[0-9]{1,9}(\.[0-9]{1,9})?$' then (v #>> '{}')::real end $$;

create or replace function halftime._s(v jsonb, n int) returns text language sql immutable as $$
  select nullif(left(case when v is null or jsonb_typeof(v) = 'null' then '' when jsonb_typeof(v) = 'string' then v #>> '{}' else v::text end, n), '') $$;

alter function halftime._ts(text) set search_path = pg_catalog;
alter function halftime._num(jsonb) set search_path = pg_catalog;
alter function halftime._s(jsonb, int) set search_path = pg_catalog;

-- ---------------------------------------------------------------- issues: the problems people run into (2026-12-01)
-- One row per kind of problem, filled by halftime_ingest as events arrive: script errors, failed requests, server
-- errors, rage taps, failed sign-ins and tracker connections, "Looks wrong" taps and written reports. The admin page
-- lists them, the team marks one fixed, and if it happens again it reopens by itself.
create table if not exists halftime.issues (
  id bigint generated always as identity primary key,
  fp text not null unique, kind text not null, title text not null, where_ text, event text,
  first_seen timestamptz not null default now(), last_seen timestamptz not null default now(),
  count int not null default 0, people text[] not null default '{}',
  status text not null default 'open' check (status in ('open', 'fixed', 'ignored')),
  note text, fixed_at timestamptz, fixed_by text, reopened int not null default 0, last_event bigint,
  test boolean not null default false
);
create index if not exists issues_seen on halftime.issues (status, last_seen desc);
alter table halftime.issues enable row level security;

-- what kind of problem an event is (null: not a problem), its title, and a fingerprint that groups repeats.
-- Numbers in messages are blanked in the fingerprint, so "line 412" and "line 413" of one bug stay one issue.
create or replace function halftime._issue(p_id bigint, ev text, val text, tgt text, pg text, st text, ex jsonb) returns jsonb
language sql immutable set search_path = pg_catalog as $$
  select case when kind is null then null else jsonb_build_object('kind', kind, 'title', left(title, 200),
    'where', left(concat_ws(' · ', nullif(pg, ''), nullif(st, '')), 120), 'fp', md5(concat_ws('|', ev, key))) end
  from (select
    case when ev in ('js_error', 'api_error', 'server_error') then 'error'
         when ev = 'rage_tap' then 'friction'
         when ev = 'feedback' or (ev = 'study_response' and val = 'wrong') then 'report'
         when (ev in ('whoop_connect', 'fitbit_connect') and val is distinct from 'connected') or (ev = 'push_status' and val = 'error')
              or (ev = 'signin' and val not in ('start', 'signout', 'ok')) then 'failure' end kind,
    case ev when 'js_error' then 'Script error: ' || coalesce(val, '?') || coalesce(' (' || nullif(tgt, '') || ')', '')
            when 'api_error' then 'Request failed: ' || coalesce(tgt, '?') || ' → ' || coalesce(val, '?')
            when 'server_error' then 'Server error in ' || coalesce(tgt, '?') || ': ' || coalesce(val, '?')
            when 'rage_tap' then 'Rage taps on ' || coalesce(nullif(nullif(tgt, ''), 'body:'), 'an empty spot')
            when 'feedback' then 'Report: ' || coalesce(ex->>'text', val, '')
            when 'study_response' then '“Looks wrong” on a suggestion: ' || coalesce(ex->>'detail', '?')
            else replace(ev, '_', ' ') || ': ' || coalesce(val, '?') end title,
    case when ev = 'feedback' then p_id::text -- every written report is its own issue
         when ev = 'study_response' then coalesce(ex->>'detail', '')
         when ev = 'rage_tap' then concat_ws('|', tgt, st)
         when ev in ('js_error', 'server_error') then concat_ws('|', regexp_replace(coalesce(val, ''), '[0-9]+', '#', 'g'), tgt)
         when ev = 'api_error' then concat_ws('|', regexp_replace(coalesce(tgt, ''), '[0-9]{3,}', '#', 'g'), val)
         else coalesce(val, '') end key) t $$;

-- ---------------------------------------------------------------- ingest (called by /api/collect only)
-- p = { rows: [event...], ip, country, region, city, test, person }
create or replace function public.halftime_ingest(p jsonb) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare n int; v text; recent int;
begin
  if jsonb_typeof(p->'rows') <> 'array' then return jsonb_build_object('ok', false, 'error', 'no rows'); end if;
  v := halftime._s(p->'rows'->0->'visitor', 64);
  if v is null then return jsonb_build_object('ok', false, 'error', 'no visitor'); end if;
  -- one browser can't flood the table: at most 2,000 events a minute per visitor
  select count(*) into recent from halftime.events where visitor = v and received_at > now() - interval '1 minute';
  if recent > 2000 then return jsonb_build_object('ok', true, 'stored', 0, 'throttled', true); end if;
  with ins as (
  insert into halftime.events (ip, country, region, city, visitor, session, name, device, os, browser, screen, viewport,
    event, page, state, target, x, y, scroll, dwell, value, client_time, seq, ref, extra, test, person, client)
  select halftime._s(p->'ip', 64), halftime._s(p->'country', 8), halftime._s(p->'region', 60), halftime._s(p->'city', 80),
    halftime._s(e->'visitor', 64), halftime._s(e->'session', 64), halftime._s(e->'name', 40),
    halftime._s(e->'device', 16), halftime._s(e->'os', 16), halftime._s(e->'browser', 24), halftime._s(e->'screen', 24), halftime._s(e->'viewport', 24),
    coalesce(halftime._s(e->'event', 40), 'unknown'), halftime._s(e->'page', 80), halftime._s(e->'state', 60), halftime._s(e->'target', 160),
    halftime._num(e->'x'), halftime._num(e->'y'), halftime._num(e->'scroll'), halftime._num(e->'dwell')::int, halftime._s(e->'value', 200),
    halftime._ts(halftime._s(e->'t', 40)), halftime._num(e->'seq')::int, halftime._s(e->'ref', 120),
    case when jsonb_typeof(e->'extra') in ('object', 'array') and length((e->'extra')::text) < 4000 then e->'extra' end,
    coalesce((p->>'test')::boolean, false), halftime._s(p->'person', 40), halftime._s(e->'client', 40)
  from jsonb_array_elements(p->'rows') with ordinality as r(e, i)
  where i <= 200 and jsonb_typeof(e) = 'object' and halftime._s(e->'visitor', 64) is not null
  on conflict (session, seq) do nothing -- a batch sent twice (retry, or resent as the page closed) is stored once
  returning *),
  -- problems become issues as they arrive (one row per kind of problem; see halftime._issue)
  iss as (select i.id, i.received_at, i.test, coalesce(i.person, i.visitor) who, i.event, halftime._issue(i.id, i.event, i.value, i.target, i.page, i.state, i.extra) k from ins i),
  agg as (select k->>'fp' fp, min(k->>'kind') kind, min(k->>'title') title, min(k->>'where') wh, min(event) ev, count(*) c,
                 array_agg(distinct who) ppl, max(id) last_id, min(received_at) first_at, max(received_at) last_at, bool_and(test) test
          from iss where k is not null group by 1),
  up as (insert into halftime.issues as t (fp, kind, title, where_, event, first_seen, last_seen, count, people, last_event, test)
         select fp, kind, title, wh, ev, first_at, last_at, c, ppl[1:200], last_id, test from agg
         on conflict (fp) do update set count = t.count + excluded.count, last_seen = excluded.last_seen, last_event = excluded.last_event,
           people = (select array_agg(distinct x) from unnest(t.people || excluded.people) x)[1:200], test = t.test and excluded.test,
           -- a problem marked fixed that happens again reopens by itself: the loop closes only when it stops happening
           reopened = t.reopened + case when t.status = 'fixed' then 1 else 0 end,
           status = case when t.status = 'fixed' then 'open' else t.status end
         returning 1)
  select count(*) into n from ins;
  return jsonb_build_object('ok', true, 'stored', n);
end $$;

-- ---------------------------------------------------------------- admin accounts and sessions
-- Create or reset an admin. Not callable from the website: run it in the SQL editor.
create or replace function public.halftime_admin_create(p_user text, p_pass text) returns void
language plpgsql security definer set search_path = halftime, public, extensions as $$
begin
  if length(p_pass) < 12 then raise exception 'password must be at least 12 characters'; end if;
  insert into halftime.admins (username, pass_hash) values (lower(p_user), crypt(p_pass, gen_salt('bf', 10)))
  on conflict (username) do update set pass_hash = excluded.pass_hash;
  delete from halftime.admin_sessions where username = lower(p_user);
end $$;

-- 8 wrong tries from one IP in 15 minutes locks that IP out for the rest of the 15 minutes
create or replace function public.halftime_admin_login(p_user text, p_pass text, p_ip text) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare h text; tok text; fails int;
begin
  select count(*) into fails from halftime.login_attempts where ip = p_ip and not ok and at > now() - interval '15 minutes';
  if fails >= 8 then return jsonb_build_object('ok', false, 'error', 'locked'); end if;
  select pass_hash into h from halftime.admins where username = lower(left(p_user, 64));
  if h is null or h <> crypt(left(p_pass, 200), h) then
    insert into halftime.login_attempts (ip, username, ok) values (p_ip, left(p_user, 64), false);
    return jsonb_build_object('ok', false, 'error', 'wrong');
  end if;
  insert into halftime.login_attempts (ip, username, ok) values (p_ip, lower(p_user), true);
  tok := encode(gen_random_bytes(32), 'hex');
  insert into halftime.admin_sessions (token_hash, username, expires_at, ip) values (encode(digest(tok, 'sha256'), 'hex'), lower(p_user), now() + interval '7 days', p_ip);
  delete from halftime.admin_sessions where expires_at < now();
  return jsonb_build_object('ok', true, 'token', tok, 'user', lower(p_user));
end $$;

create or replace function halftime._who(p_token text) returns text
language sql stable security definer set search_path = halftime, public, extensions as $$
  select username from halftime.admin_sessions where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') and expires_at > now() $$;

create or replace function public.halftime_admin_logout(p_token text) returns void
language sql security definer set search_path = halftime, public, extensions as $$
  delete from halftime.admin_sessions where token_hash = encode(digest(coalesce(p_token, ''), 'sha256'), 'hex') $$;

create or replace function public.halftime_admin_password(p_token text, p_old text, p_new text) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare u text := halftime._who(p_token); h text;
begin
  if u is null then return jsonb_build_object('ok', false, 'error', 'auth'); end if;
  select pass_hash into h from halftime.admins where username = u;
  if h <> crypt(p_old, h) then return jsonb_build_object('ok', false, 'error', 'wrong'); end if;
  if length(p_new) < 12 then return jsonb_build_object('ok', false, 'error', 'short'); end if;
  update halftime.admins set pass_hash = crypt(p_new, gen_salt('bf', 10)) where username = u;
  delete from halftime.admin_sessions where username = u and token_hash <> encode(digest(p_token, 'sha256'), 'hex');
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- the dashboard's data
-- p_args: { range: "live" | "today" | "24h" | "7d" | "all", tests: bool, page, state, visitor }
create or replace function public.halftime_admin_data(p_token text, p_view text, p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare
  u text := halftime._who(p_token);
  rng text := coalesce(p_args->>'range', '24h');
  since timestamptz := case rng when 'live' then now() - interval '30 minutes' when 'today' then date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York'
                                when '24h' then now() - interval '24 hours' when '7d' then now() - interval '7 days' else '-infinity'::timestamptz end;
  tests boolean := coalesce((p_args->>'tests')::boolean, false);
  res jsonb;
begin
  if u is null then return jsonb_build_object('error', 'auth'); end if;

  create temp table if not exists _ev on commit drop as select * from halftime.events limit 0;
  truncate _ev;
  if p_view in ('visitor', 'heat', 'me') then null;
  else insert into _ev select * from halftime.events where received_at >= since and (tests or not test); end if;

  if p_view = 'me' then
    return jsonb_build_object('user', u, 'total', (select count(*) from halftime.events where not test), 'since', (select min(received_at) from halftime.events where not test));

  elsif p_view = 'pulse' then
    select jsonb_build_object(
      'now', (select count(distinct visitor) from halftime.events where received_at > now() - interval '2 minutes' and (tests or not test)),
      'active', coalesce((select jsonb_agg(a order by a->>'last' desc) from (
          select distinct on (visitor) jsonb_build_object('visitor', visitor, 'name', name, 'page', page, 'state', state, 'device', device, 'os', os,
                 'city', city, 'last', received_at, 'event', event) a
          from halftime.events where received_at > now() - interval '2 minutes' and (tests or not test)
          order by visitor, received_at desc) s), '[]'),
      'visitors', (select count(distinct visitor) from _ev),
      'sessions', (select count(distinct session) from _ev),
      'signed_in', (select count(distinct person) from _ev where person is not null), -- was 'named' (old typed names); 2026-12-11
      'events',   (select count(*) from _ev),
      'errors',   (select count(*) from _ev where event = 'js_error'),
      'rage',     (select count(*) from _ev where event = 'rage_tap'),
      'qr',       (select count(distinct visitor) from _ev where event = 'page_view' and extra->>'q' like '%src=qr%'),
      -- median, not mean (2026-12-11): 16 visits left open for hours put the mean at 276 min against a 3-min median
      'median_minutes', (select round((percentile_cont(0.5) within group (order by m))::numeric, 1) from (select extract(epoch from max(received_at) - min(received_at)) / 60 m from _ev group by session having count(*) > 3) t),
      'series', coalesce((select jsonb_agg(jsonb_build_array(b, v, e) order by b) from (
          select date_bin(case when rng in ('live') then interval '1 minute' when rng in ('today', '24h') then interval '30 minutes' when rng = '7d' then interval '6 hours' else interval '1 day' end, received_at at time zone 'America/New_York', '2026-01-01') at time zone 'America/New_York' b,
                 count(distinct visitor) v, count(*) e from _ev group by 1) t), '[]'),
      'feed', coalesce((select jsonb_agg(f) from (select jsonb_build_object('at', received_at, 'name', coalesce(name, left(visitor, 6)), 'visitor', visitor, 'event', event, 'page', page, 'state', state, 'value', value, 'target', target) f
          from _ev where event in ('screen_view', 'account_created', 'identify', 'tour_done', 'tour_skip', 'rage_tap', 'js_error', 'calendar_connected', 'consent')
          order by received_at desc limit 40) t), '[]')
    ) into res;

  elsif p_view = 'funnel' then
    with v as (
      select visitor,
        bool_or(page = '/') landed, bool_or(page = '/start') started, bool_or(event = 'account_created') created, bool_or(event = 'identify') named,
        bool_or(page = '/app') app, bool_or(event = 'tour_done') tour, bool_or(event = 'screen_view' and value = 'walk') saw,
        bool_or(event = 'screen_view' and value in ('running', 'walking', 'live')) took,
        (array_agg(extra->>'role' order by received_at desc) filter (where event = 'account_created'))[1] role,
        (array_agg(value order by received_at desc) filter (where event = 'account_created'))[1] wearable
      from _ev group by visitor)
    select jsonb_build_object(
      'steps', jsonb_build_array(
        jsonb_build_array('Opened the landing page', count(*) filter (where landed)),
        jsonb_build_array('Went to log in or set up', count(*) filter (where started)),
        jsonb_build_array('Typed a name', count(*) filter (where named)),
        jsonb_build_array('Finished setup', count(*) filter (where created)),
        jsonb_build_array('Opened the app', count(*) filter (where app)),
        jsonb_build_array('Finished the tour', count(*) filter (where tour)),
        jsonb_build_array('Saw "Short walk now?"', count(*) filter (where saw)),
        jsonb_build_array('Took the walk', count(*) filter (where took))),
      'roles', coalesce((select jsonb_object_agg(coalesce(role, 'unknown'), c) from (select role, count(*) c from v where created group by role) r), '{}'),
      'wearables', coalesce((select jsonb_object_agg(coalesce(wearable, 'unknown'), c) from (select wearable, count(*) c from v where created group by wearable) w), '{}'),
      'setup_steps', coalesce((select jsonb_agg(jsonb_build_array(value, c) order by c desc) from (
          select value, count(distinct visitor) c from _ev where page = '/start' and event = 'screen_view' group by value) s), '[]')
    ) into res from v;

  elsif p_view = 'screens' then
    select jsonb_build_object(
      'screens', coalesce((select jsonb_agg(s order by (s->>'views')::int desc) from (
          select jsonb_build_object('page', page, 'screen', value, 'views', count(*), 'people', count(distinct visitor),
                 'avg_s', round(avg(dwell)::numeric / 1000, 1), 'median_s', round((percentile_cont(0.5) within group (order by dwell))::numeric / 1000, 1),
                 'avg_scroll', round(avg(scroll)::numeric)) s
          from _ev where event = 'screen_leave' and dwell between 0 and 3600000 group by page, value) t), '[]'),
      'exits', coalesce((select jsonb_agg(jsonb_build_array(page, value, c) order by c desc) from (
          select page, value, count(*) c from (select distinct on (session) page, value from _ev where event = 'screen_view' order by session, received_at desc) l group by page, value) t), '[]'),
      'attention', coalesce((select jsonb_agg(jsonb_build_array(target, s, p) order by s desc) from (
          select target, round(sum(dwell)::numeric / 1000) s, count(distinct visitor) p from _ev where event = 'attention' group by target) t), '[]'),
      'scroll', coalesce((select jsonb_agg(jsonb_build_array(state, scroll, c) order by state, scroll) from (
          select state, scroll, count(distinct session) c from _ev where event = 'scroll_depth' and page = '/' group by state, scroll) t), '[]')
    ) into res;

  elsif p_view = 'tour' then
    select jsonb_build_object(
      'steps', coalesce((select jsonb_agg(jsonb_build_array(value, c) order by o) from (
          select value, count(distinct visitor) c, min(case value when 'compare' then 0 when 'pill' then 1 when 'forecast' then 2 when 'body' then 3 when 'calendar' then 4
                 when 'card' then 5 when 'sources' then 6 when 'decide' then 7 when 'tabs' then 8 else 9 end) o
          from _ev where event = 'tour_step' group by value) t), '[]'),
      'started', (select count(distinct visitor) from _ev where event = 'tour_step'),
      'done',    (select count(distinct visitor) from _ev where event = 'tour_done'),
      'skipped', (select count(distinct visitor) from _ev where event = 'tour_skip'),
      'skipped_at', coalesce((select jsonb_agg(jsonb_build_array(step, c) order by c desc) from (
          select (select value from _ev s where s.session = k.session and s.event = 'tour_step' and s.received_at <= k.received_at order by s.received_at desc, s.seq desc limit 1) step, count(*) c
          from _ev k where k.event = 'tour_skip' group by 1) t), '[]'),
      'replays', (select count(*) from _ev where event = 'tap' and target ~* '(replay the tour|take the tour)')
    ) into res;

  elsif p_view = 'taps' then
    select jsonb_build_object(
      'top', coalesce((select jsonb_agg(jsonb_build_array(page, target, c, p) order by c desc) from (
          select page, target, count(*) c, count(distinct visitor) p from _ev where event = 'tap' group by page, target order by c desc limit 40) t), '[]'),
      'rage', coalesce((select jsonb_agg(jsonb_build_array(page, state, target, c) order by c desc) from (
          select page, state, target, count(*) c from _ev where event = 'rage_tap' group by page, state, target order by c desc limit 20) t), '[]'),
      'dead', coalesce((select jsonb_agg(jsonb_build_array(page, state, target, c) order by c desc) from (
          select page, state, target, count(*) c from _ev where event = 'dead_tap' group by page, state, target order by c desc limit 20) t), '[]'),
      'screens', coalesce((select jsonb_agg(jsonb_build_array(page, state, c) order by c desc) from (
          select page, state, count(*) c from _ev where event in ('tap', 'dead_tap') and x is not null group by page, state order by c desc limit 40) t), '[]')
    ) into res;

  elsif p_view = 'heat' then
    select jsonb_build_object('points', coalesce(jsonb_agg(jsonb_build_array(x, y, case event when 'tap' then 0 when 'dead_tap' then 1 else 2 end, device)), '[]'),
      'n', (select count(*) from halftime.events where received_at >= since and (tests or not test) and event in ('tap', 'dead_tap', 'rage_tap') and x is not null
              and page = p_args->>'page' and coalesce(state, '') = coalesce(p_args->>'state', '')))
    into res from (select x, y, event, device from halftime.events
      where received_at >= since and (tests or not test) and event in ('tap', 'dead_tap', 'rage_tap') and x is not null
        and page = p_args->>'page' and coalesce(state, '') = coalesce(p_args->>'state', '') order by received_at desc limit 4000) t;

  elsif p_view = 'visitors' then
    select coalesce(jsonb_agg(v order by v->>'last' desc), '[]') into res from (
      select jsonb_build_object('visitor', visitor,
        'name', (array_agg(name order by received_at desc) filter (where name is not null))[1],
        'first', min(received_at), 'last', max(received_at), 'ip', (array_agg(ip order by received_at desc))[1],
        'city', (array_agg(city order by received_at desc))[1], 'region', (array_agg(region order by received_at desc))[1], 'country', (array_agg(country order by received_at desc))[1],
        'device', (array_agg(device order by received_at desc))[1], 'os', (array_agg(os order by received_at desc))[1], 'browser', (array_agg(browser order by received_at desc))[1],
        'viewport', (array_agg(viewport order by received_at desc))[1],
        'sessions', count(distinct session), 'events', count(*), 'taps', count(*) filter (where event = 'tap'),
        'minutes', round((sum(dwell) filter (where event = 'screen_leave'))::numeric / 60000, 1),
        'role', (array_agg(extra->>'role' order by received_at desc) filter (where event = 'account_created'))[1],
        'wearable', (array_agg(value order by received_at desc) filter (where event = 'account_created'))[1],
        'stage', case when bool_or(event = 'screen_view' and value = 'walk') then 'saw suggestion' when bool_or(event = 'tour_done') then 'finished tour'
                      when bool_or(page = '/app') then 'opened app' when bool_or(event = 'account_created') then 'finished setup'
                      when bool_or(page = '/start') then 'started setup' else 'landing only' end,
        'qr', bool_or(event = 'page_view' and extra->>'q' like '%src=qr%'),
        'errors', count(*) filter (where event = 'js_error')) v
      from _ev group by visitor order by max(received_at) desc limit 500) t;

  elsif p_view = 'visitor' then
    select jsonb_build_object('events', coalesce(jsonb_agg(e order by (e->>'id')::bigint desc), '[]')) into res from (
      select jsonb_build_object('id', id, 'at', received_at, 'session', session, 'event', event, 'page', page, 'state', state, 'target', target, 'value', value,
             'x', x, 'y', y, 'scroll', scroll, 'dwell', dwell, 'name', name, 'ip', ip, 'city', city, 'device', device, 'os', os, 'browser', browser, 'viewport', viewport,
             'extra', case when event = 'movement' then null else extra end) e
      from halftime.events where visitor = p_args->>'visitor' and (tests or not test) order by id desc limit 1500) t;

  elsif p_view = 'devices' then
    select jsonb_build_object(
      'devices', coalesce((select jsonb_agg(jsonb_build_array(device, os, browser, c) order by c desc) from (select device, os, browser, count(distinct visitor) c from _ev group by 1, 2, 3) t), '[]'),
      'viewports', coalesce((select jsonb_agg(jsonb_build_array(viewport, c) order by c desc) from (select viewport, count(distinct visitor) c from _ev group by 1 order by 2 desc limit 15) t), '[]'),
      'places', coalesce((select jsonb_agg(jsonb_build_array(country, region, city, c) order by c desc) from (select country, region, city, count(distinct visitor) c from _ev group by 1, 2, 3 order by 4 desc limit 30) t), '[]'),
      'sources', coalesce((select jsonb_agg(jsonb_build_array(s, c) order by c desc) from (
          select case when extra->>'q' like '%src=qr%' then 'QR code' when coalesce(ref, '') = '' then 'Direct / typed' else ref end s, count(distinct visitor) c
          from _ev where event = 'page_view' group by 1) t), '[]'),
      'prefs', jsonb_build_object('dark', (select count(distinct visitor) from _ev where event = 'page_view' and extra->>'dark' = 'true'),
                                  'reduce_motion', (select count(distinct visitor) from _ev where event = 'page_view' and extra->>'reduceMotion' = 'true'),
                                  'returning', (select count(distinct visitor) from _ev where event = 'page_view' and extra->>'returning' = 'true'))
    ) into res;

  elsif p_view = 'health' then
    select jsonb_build_object(
      'lcp', coalesce((select jsonb_agg(jsonb_build_array(page, p50, p75, n)) from (select page, percentile_cont(0.5) within group (order by value::numeric) p50, percentile_cont(0.75) within group (order by value::numeric) p75, count(*) n
          from _ev where event = 'lcp' and value ~ '^[0-9.]+$' group by page) t), '[]'),
      'cls', coalesce((select jsonb_agg(jsonb_build_array(page, p75, n)) from (select page, percentile_cont(0.75) within group (order by value::numeric) p75, count(*) n
          from _ev where event = 'cls' and value ~ '^[0-9.]+$' group by page) t), '[]'),
      'slow', coalesce((select jsonb_agg(jsonb_build_array(page, target, c, mx) order by c desc) from (select page, target, count(*) c, max(value::numeric) mx
          from _ev where event = 'slow_interaction' and value ~ '^[0-9.]+$' group by page, target order by c desc limit 15) t), '[]'),
      'load', coalesce((select jsonb_agg(jsonb_build_array(page, p50, n)) from (select page, percentile_cont(0.5) within group (order by (extra->>'load')::numeric) p50, count(*) n
          from _ev where event = 'perf' and extra->>'load' ~ '^[0-9]+$' and (extra->>'load')::numeric > 0 group by page) t), '[]'),
      'errors', coalesce((select jsonb_agg(jsonb_build_array(value, target, c, last, p) order by c desc) from (select value, target, count(*) c, max(received_at) last, count(distinct visitor) p
          from _ev where event = 'js_error' group by value, target order by c desc limit 25) t), '[]'),
      'opted_out', (select count(distinct visitor) from _ev where event = 'consent' and value = 'opt_out')
    ) into res;

  elsif p_view = 'export' then
    select coalesce(jsonb_agg(jsonb_build_array(received_at, ip, country, region, city, visitor, session, name, device, os, browser, screen, viewport,
           event, page, state, target, x, y, scroll, dwell, value, client_time, seq, ref, extra) order by id), '[]') into res
    from (select * from _ev order by id desc limit 50000) t;

  else
    return jsonb_build_object('error', 'unknown view');
  end if;
  return coalesce(res, '{}'::jsonb);
end $$;

-- ---------------------------------------------------------------- who can call what
revoke all on function public.halftime_ingest(jsonb), public.halftime_admin_create(text, text), public.halftime_admin_login(text, text, text),
  public.halftime_admin_logout(text), public.halftime_admin_password(text, text, text), public.halftime_admin_data(text, text, jsonb) from public, anon, authenticated;
revoke all on function halftime._ts(text), halftime._num(jsonb), halftime._s(jsonb, int), halftime._who(text) from public, anon, authenticated;
grant execute on function public.halftime_ingest(jsonb), public.halftime_admin_login(text, text, text), public.halftime_admin_logout(text),
  public.halftime_admin_password(text, text, text), public.halftime_admin_data(text, text, jsonb) to anon;
-- halftime_admin_create stays with the database owner only (SQL editor).

-- ================================================================ real study sessions (added 2026-11-13)
-- Study sessions, suggestions, check-ins and the SUS survey arrive as ordinary events through halftime_ingest
-- (study_start, study_suggest, study_response, study_break, study_end, study_checkin, study_sus, consent_study),
-- each with extra.study = the session's id and extra.arm = 'halftime' | 'pomodoro'. Nothing new is needed to store
-- them. What is new here: Web Push delivery, "Delete my data", and the admin view that compares the two arms.

-- ---------------------------------------------------------------- web push: one address per visitor, and a queue
create table if not exists halftime.push_subs (
  visitor text primary key, endpoint text not null, p256dh text not null, auth text not null,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(), test boolean not null default false
);
create table if not exists halftime.push_jobs (
  id bigint generated always as identity primary key,
  visitor text not null, study text, kind text not null, m integer not null default 0,
  fire_at timestamptz not null, state text not null default 'pending', -- pending → claimed → sent | failed; or cancelled | expired
  token text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  attempts integer not null default 0, claimed_at timestamptz, sent_at timestamptz, status integer, error text,
  created_at timestamptz not null default now(), test boolean not null default false
);
create index if not exists push_jobs_due on halftime.push_jobs (fire_at) where state = 'pending';
create index if not exists push_jobs_visitor on halftime.push_jobs (visitor, state);
alter table halftime.push_subs enable row level security;
alter table halftime.push_jobs enable row level security;

-- p = { visitor, endpoint, p256dh, auth, test }
create or replace function public.halftime_push_save(p jsonb) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare v text := halftime._s(p->'visitor', 64);
begin
  -- only real browser push services (the same list as site/api/_webpush.js), and a ceiling on how many phones
  if v is null or length(v) < 16 or coalesce(halftime._s(p->'endpoint', 600), '') !~ '^https://([a-z0-9-]+\.)*(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)/'
    then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  if not exists (select 1 from halftime.push_subs where visitor = v) and (select count(*) from halftime.push_subs) >= 2000 then return jsonb_build_object('ok', false, 'error', 'full'); end if;
  insert into halftime.push_subs (visitor, endpoint, p256dh, auth, test)
  values (v, halftime._s(p->'endpoint', 600), halftime._s(p->'p256dh', 200), halftime._s(p->'auth', 80), coalesce((p->>'test')::boolean, false))
  on conflict (visitor) do update set endpoint = excluded.endpoint, p256dh = excluded.p256dh, auth = excluded.auth, updated_at = now(), test = excluded.test;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.halftime_push_remove(p_visitor text) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
begin
  update halftime.push_jobs set state = 'cancelled' where visitor = p_visitor and state = 'pending';
  delete from halftime.push_subs where visitor = p_visitor;
  return jsonb_build_object('ok', true);
end $$;

-- p = { visitor, study, jobs: [{ kind, at, m }], replace, test }. Only for a visitor with a saved push address;
-- at most 24 notifications, each within the next 12 hours. The words sent are fixed templates picked by `kind`
-- (site/api/push.js), so this can't be used to send free text.
create or replace function public.halftime_push_schedule(p jsonb) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare v text := halftime._s(p->'visitor', 64); n int;
begin
  if v is null or jsonb_typeof(p->'jobs') <> 'array' then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  if not exists (select 1 from halftime.push_subs where visitor = v) then return jsonb_build_object('ok', true, 'scheduled', 0, 'reason', 'no_sub'); end if;
  if coalesce((p->>'replace')::boolean, true) then update halftime.push_jobs set state = 'cancelled' where visitor = v and state = 'pending'; end if;
  -- one phone can't fill the queue: at most 30 waiting, and 400 queued a day
  if (select count(*) from halftime.push_jobs where visitor = v and state = 'pending') + least(jsonb_array_length(p->'jobs'), 24) > 30
     or (select count(*) from halftime.push_jobs where visitor = v and created_at > now() - interval '1 day') > 400 then return jsonb_build_object('ok', true, 'scheduled', 0, 'reason', 'limit'); end if;
  insert into halftime.push_jobs (visitor, study, kind, m, fire_at, test)
  select v, halftime._s(p->'study', 64), halftime._s(j->'kind', 24), coalesce(halftime._num(j->'m')::int, 0), halftime._ts(halftime._s(j->'at', 40)), coalesce((p->>'test')::boolean, false)
  from jsonb_array_elements(p->'jobs') with ordinality as r(j, i)
  where i <= 24 and halftime._s(j->'kind', 24) in ('suggest_walk', 'suggest_break', 'suggest_keep', 'break_over', 'pomo_break', 'pomo_work')
    and halftime._ts(halftime._s(j->'at', 40)) between now() - interval '1 minute' and now() + interval '12 hours';
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'scheduled', n);
end $$;

-- p = { visitor, study, kinds: [..] | null }
create or replace function public.halftime_push_cancel(p jsonb) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare n int;
begin
  update halftime.push_jobs set state = 'cancelled'
  where visitor = halftime._s(p->'visitor', 64) and state = 'pending'
    and (halftime._s(p->'study', 64) is null or study = halftime._s(p->'study', 64))
    and (jsonb_typeof(p->'kinds') <> 'array' or kind in (select jsonb_array_elements_text(p->'kinds')));
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'cancelled', n);
end $$;

-- Called by /api/push?op=send with the id and one-time token the timer below handed it.
create or replace function public.halftime_push_take(p_id bigint, p_token text) returns jsonb
language sql security definer set search_path = halftime, public, extensions as $$
  select coalesce((select jsonb_build_object('ok', true, 'kind', j.kind, 'm', j.m, 'study', j.study, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)
    from halftime.push_jobs j join halftime.push_subs s on s.visitor = j.visitor
    where j.id = p_id and j.token = p_token and j.state = 'claimed'), jsonb_build_object('ok', false)) $$;

create or replace function public.halftime_push_result(p_id bigint, p_token text, p_status int, p_error text default '') returns void
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare v text;
begin
  update halftime.push_jobs set state = case when p_status between 200 and 299 then 'sent' when p_status in (404, 410) or attempts >= 3 then 'failed' else 'pending' end,
    sent_at = now(), status = p_status, error = nullif(left(p_error, 200), '')
  where id = p_id and token = p_token and state = 'claimed' returning visitor into v;
  if v is not null and p_status in (404, 410) then delete from halftime.push_subs where visitor = v; end if; -- the phone removed the app or turned notifications off
end $$;

-- The timer: every 30 seconds pg_cron runs this. It hands notifications that are due to the website, which signs
-- and sends them (the signing key lives only in Vercel). Not in the public schema, so the website's key can't call it.
create extension if not exists pg_net;
create extension if not exists pg_cron;
create or replace function halftime._push_tick() returns void
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare j jsonb;
begin
  update halftime.push_jobs set state = case when attempts >= 3 then 'failed' else 'pending' end where state = 'claimed' and claimed_at < now() - interval '90 seconds';
  update halftime.push_jobs set state = 'expired' where state = 'pending' and fire_at < now() - interval '10 minutes'; -- too late to be useful
  with due as (
    update halftime.push_jobs set state = 'claimed', claimed_at = now(), attempts = attempts + 1
    where id in (select id from halftime.push_jobs where state = 'pending' and fire_at <= now() order by fire_at limit 100 for update skip locked)
    returning id, token)
  select jsonb_agg(jsonb_build_object('id', id, 'token', token)) into j from due;
  if j is not null then
    perform net.http_post(url := 'https://halftime-study.vercel.app/api/push?op=send', body := jsonb_build_object('jobs', j),
      headers := '{"Content-Type": "application/json"}'::jsonb, timeout_milliseconds := 9000);
  end if;
  delete from halftime.push_jobs where created_at < now() - interval '14 days';
end $$;
revoke all on function halftime._push_tick() from public, anon, authenticated;
select cron.unschedule(jobid) from cron.job where jobname in ('halftime-push', 'halftime-cron-clean');
select cron.schedule('halftime-push', '30 seconds', 'select halftime._push_tick()');
select cron.schedule('halftime-cron-clean', '17 9 * * *', $c$delete from cron.job_run_details where end_time < now() - interval '1 day' and jobid in (select jobid from cron.job where jobname like 'halftime-%')$c$);

-- ---------------------------------------------------------------- "Delete my data" (called by /api/forget)
-- Removes everything stored for one browser's visitor id. The id is a random uuid made on the phone.
drop function if exists public.halftime_forget(text);
create or replace function public.halftime_forget(p_visitor text, p_person text default null) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare n int;
begin
  if p_visitor is null or length(p_visitor) < 16 then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  if p_person is not null and p_person !~ '^p_[0-9a-f]{20}$' then p_person := null; end if;
  delete from halftime.push_jobs where visitor = p_visitor;
  delete from halftime.push_subs where visitor = p_visitor;
  delete from halftime.events where visitor = p_visitor or (p_person is not null and person = p_person);
  get diagnostics n = row_count;
  -- their written reports go too, and they drop out of every other issue's list of people
  delete from halftime.issues where kind = 'report' and people <@ array_remove(array[p_visitor, p_person], null);
  update halftime.issues set people = array_remove(array_remove(people, p_visitor), p_person)
    where people && array_remove(array[p_visitor, p_person], null);
  -- one anonymous marker, so the admin page can count deletions without keeping anything about the person
  if n > 0 then insert into halftime.events (visitor, event, value) values ('deleted', 'data_deleted', n::text); end if;
  return jsonb_build_object('ok', true, 'deleted', n);
end $$;

-- ---------------------------------------------------------------- admin: the two arms side by side
-- p_args: { range, tests }. Sessions run at test speed (?speed=, extra.qa) count only when "Load tests" is ticked.
create or replace function public.halftime_admin_study(p_token text, p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare
  u text := halftime._who(p_token);
  rng text := coalesce(p_args->>'range', '24h');
  since timestamptz := case rng when 'live' then now() - interval '30 minutes' when 'today' then date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York'
                                when '24h' then now() - interval '24 hours' when '7d' then now() - interval '7 days' else '-infinity'::timestamptz end;
  tests boolean := coalesce((p_args->>'tests')::boolean, false);
  res jsonb;
begin
  if u is null then return jsonb_build_object('error', 'auth'); end if;
  with ev as (
    select * from halftime.events where received_at >= since and (tests or not test)
      and event in ('study_start', 'study_suggest', 'study_response', 'study_break', 'study_end', 'study_reclass', 'study_checkin', 'study_sus', 'consent_study', 'push_status', 'data_deleted')),
  s as (
    select extra->>'study' sid, visitor, (array_agg(name order by received_at desc) filter (where name is not null))[1] nm,
      max(extra->>'arm') arm, bool_or(extra->>'qa' = 'true') qa,
      min(received_at) filter (where event = 'study_start') started,
      max(halftime._num(extra->'n')) filter (where event = 'study_start') n,
      max(halftime._num(extra->'planned')) filter (where event = 'study_start') planned,
      max(halftime._num(extra->'sleep_h')) filter (where event = 'study_start') sleep_h,
      max(extra->>'sleep_src') filter (where event = 'study_start') sleep_src,
      max(extra->>'push') filter (where event = 'study_start') push,
      bool_or(event = 'study_end') ended,
      -- "that was for studying" (2026-12-06): minutes moved back from distraction to study after the session ended
      max(halftime._num(extra->'minutes')) filter (where event = 'study_end') + coalesce(sum(halftime._num(extra->'min')) filter (where event = 'study_reclass'), 0) minutes,
      coalesce(sum(halftime._num(extra->'min')) filter (where event = 'study_reclass'), 0) reclass_min,
      max(halftime._num(extra->'break_min')) filter (where event = 'study_end') break_min,
      -- Mac, only with distraction apps or sites picked (ADR-005); null = not measured (greatest() would turn null into 0)
      case when max(halftime._num(extra->'distract_min')) filter (where event = 'study_end') is not null then
        greatest(0, max(halftime._num(extra->'distract_min')) filter (where event = 'study_end') - coalesce(sum(halftime._num(extra->'min')) filter (where event = 'study_reclass'), 0)) end distract_min,
      count(*) filter (where event = 'study_suggest') suggested,
      count(*) filter (where event = 'study_suggest' and extra->>'via' = 'push') via_push,
      count(*) filter (where event = 'study_response' and value = 'take') taken,
      count(*) filter (where event = 'study_response' and value = 'keep') kept,
      count(*) filter (where event = 'study_response' and value = 'snooze') snoozed,
      count(*) filter (where event = 'study_response' and value = 'wrong') wrong_taps,
      count(*) filter (where event = 'study_break' and value = 'manual') manual_breaks,
      bool_or(event = 'study_checkin') checked,
      max(extra->>'finished') filter (where event = 'study_checkin') finished,
      max(extra->>'place') filter (where event = 'study_checkin') place, -- 2026-12-06: "better place to study?" yes / no / unsure
      max(halftime._num(extra->'timing')) filter (where event = 'study_checkin') timing, -- break timing: −1 too soon … 0 spot on … +1 too late
      max(extra->>'wrong') filter (where event = 'study_checkin') wrong,
      max(extra->'task'->>'id') filter (where event = 'study_checkin') task_id,
      max(halftime._num(extra->'task'->'score')) filter (where event = 'study_checkin') score
    from ev where event like 'study\_%' and event <> 'study_sus' and extra ? 'study' group by 1, 2),
  ok as (select * from s where arm in ('halftime', 'pomodoro') and started is not null and (tests or not coalesce(qa, false))),
  arms as (
    select arm, jsonb_build_object('arm', arm, 'sessions', count(*), 'people', count(distinct visitor), 'ended', count(*) filter (where ended), 'checkins', count(*) filter (where checked),
      'avg_min', round(avg(minutes)::numeric, 1), 'median_min', round((percentile_cont(0.5) within group (order by minutes))::numeric, 1), 'avg_planned', round(avg(planned)::numeric, 1),
      'suggested', sum(suggested), 'via_push', sum(via_push), 'taken', sum(taken), 'kept', sum(kept), 'snoozed', sum(snoozed), 'wrong_taps', sum(wrong_taps), 'manual_breaks', sum(manual_breaks),
      'fin_yes', count(*) filter (where finished = 'yes'), 'fin_mostly', count(*) filter (where finished = 'mostly'), 'fin_no', count(*) filter (where finished = 'no'),
      'place_yes', count(*) filter (where place = 'yes'), 'place_no', count(*) filter (where place = 'no'), 'place_unsure', count(*) filter (where place = 'unsure'),
      'timing_n', count(timing), 'timing_avg', round(avg(timing)::numeric, 2), 'timing_soon', count(*) filter (where timing <= -0.2),
      'timing_spot', count(*) filter (where timing > -0.2 and timing < 0.2), 'timing_late', count(*) filter (where timing >= 0.2),
      'wrong_no', count(*) filter (where wrong = 'no'), 'wrong_timing', count(*) filter (where wrong = 'timing'), 'wrong_reason', count(*) filter (where wrong = 'reason'), 'wrong_none', count(*) filter (where wrong = 'none'),
      'score_n', count(score), 'score_avg', round(avg(score)::numeric, 1), 'score_sd', round(stddev_samp(score)::numeric, 1),
      -- 2026-12-06: distraction minutes by arm (sessions that measured them: the Mac app, with something picked)
      'distract_n', count(distract_min), 'distract_any', count(*) filter (where distract_min > 0), 'distract_avg', round(avg(distract_min)::numeric, 1),
      'distract_share', round(avg(distract_min / nullif(minutes + distract_min, 0))::numeric, 3),
      'reclass_n', count(*) filter (where reclass_min > 0), 'reclass_min', sum(reclass_min)) a
    from ok group by arm)
  select jsonb_build_object(
    'arms', coalesce((select jsonb_agg(a order by arm) from arms), '[]'),
    'people', (select count(distinct visitor) from ok),
    'both_arms', (select count(*) from (select visitor from ok group by visitor having count(distinct arm) = 2) t),
    'sessions', coalesce((select jsonb_agg(x order by x->>'started' desc) from (select jsonb_build_object('study', sid, 'visitor', visitor, 'name', coalesce(nm, left(visitor, 6)), 'arm', arm, 'qa', coalesce(qa, false),
        'n', n, 'started', started, 'planned', planned, 'minutes', minutes, 'break_min', break_min, 'distract_min', distract_min, 'ended', ended, 'sleep_h', sleep_h, 'sleep_src', sleep_src, 'push', push,
        'suggested', suggested, 'via_push', via_push, 'taken', taken, 'kept', kept, 'snoozed', snoozed, 'checked', checked, 'finished', finished, 'place', place, 'timing', timing, 'wrong', wrong, 'task', task_id, 'score', score) x
      from ok order by started desc limit 300) t), '[]'),
    'sus', coalesce((select jsonb_agg(jsonb_build_object('visitor', visitor, 'name', coalesce(name, left(visitor, 6)), 'at', received_at, 'score', halftime._num(to_jsonb(value)), 'answers', extra->'answers', 'sessions', extra->'sessions') order by received_at desc)
      from ev where event = 'study_sus' and (tests or extra->>'qa' is distinct from 'true')), '[]'),
    'consent', coalesce((select jsonb_object_agg(value, c) from (select value, count(distinct visitor) c from ev where event = 'consent_study' and value is not null group by value) t), '{}'),
    'push', coalesce((select jsonb_object_agg(value, c) from (select value, count(distinct visitor) c from (select distinct on (visitor) visitor, value from ev where event = 'push_status' and value is not null order by visitor, received_at desc) l group by value) t), '{}'),
    'jobs', coalesce((select jsonb_object_agg(state, c) from (select state, count(*) c from halftime.push_jobs where created_at >= since and (tests or not test) group by state) t), '{}'),
    'subs', (select count(*) from halftime.push_subs where tests or not test),
    'deleted', (select count(*) from ev where event = 'data_deleted')
  ) into res;
  return coalesce(res, '{}'::jsonb);
end $$;

revoke all on function public.halftime_push_save(jsonb), public.halftime_push_remove(text), public.halftime_push_schedule(jsonb), public.halftime_push_cancel(jsonb),
  public.halftime_push_take(bigint, text), public.halftime_push_result(bigint, text, int, text), public.halftime_forget(text, text), public.halftime_admin_study(text, jsonb) from public, anon, authenticated;
grant execute on function public.halftime_push_save(jsonb), public.halftime_push_remove(text), public.halftime_push_schedule(jsonb), public.halftime_push_cancel(jsonb),
  public.halftime_push_take(bigint, text), public.halftime_push_result(bigint, text, int, text), public.halftime_forget(text, text), public.halftime_admin_study(text, jsonb) to anon;

-- ---------------------------------------------------------------- admin: the Evaluation and EDA tabs (2026-12-10, Heramb)
-- Applied to production 2026-12-11 (Heramb: "apply it"; Supabase migration halftime_admin_eval; eda counts fixed the same day). On a database
-- without it, /admin shows "needs the database update" on those two tabs (the Evaluation tab's synthetic part still works).
-- p_view: evaluation {range, tests} · eda {range, tests}. Admins only, like halftime_admin_study.
-- evaluation: one row per Halftime-timing session with the break threshold before (bf_t) and after (bf_t_after) the
--   person's answers, so /admin can draw how feedback moves each person's threshold. who = the coded login, or "v:" +
--   the browser id. Test-speed and fast-forwarded sessions (extra.qa) count only with "Load tests".
-- eda: counts for the charts: people and sessions by day, clients, devices, arms, sleep sources, trackers,
--   session lengths, start hours, consent and the steps. Sessions are counted once each, by study id (2026-12-11:
--   some sessions log study_end twice, which made "ended" larger than "started"). The steps are a real funnel: each
--   counts people who also did every step before it; "Opened the app" is /v2, the older /app and /start, or the Mac
--   app. Sign-in isn't a step (it came on Dec 1, after the first users joined); it's the "Signed in" number.
create or replace function public.halftime_admin_eval(p_token text, p_view text, p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare
  u text := halftime._who(p_token);
  rng text := coalesce(p_args->>'range', 'all');
  since timestamptz := case rng when 'live' then now() - interval '30 minutes' when 'today' then date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York'
                                when '24h' then now() - interval '24 hours' when '7d' then now() - interval '7 days' else '-infinity'::timestamptz end;
  tests boolean := coalesce((p_args->>'tests')::boolean, false);
  res jsonb;
begin
  if u is null then return jsonb_build_object('error', 'auth'); end if;
  if p_view = 'evaluation' then
    with ev as (
      select received_at, visitor, person, event, value, extra from halftime.events
      where received_at >= since and (tests or not test) and extra ? 'study'
        and event in ('study_start', 'study_suggest', 'study_response', 'study_end', 'study_checkin')),
    s as (
      select extra->>'study' sid, visitor, max(person) person, max(extra->>'arm') arm, bool_or(extra->>'qa' = 'true') qa,
        min(received_at) filter (where event = 'study_start') started,
        max(extra->>'rule') filter (where event in ('study_start', 'study_end')) rule,
        max(halftime._num(extra->'bf_t')) filter (where event = 'study_start') t_start,
        max(halftime._num(extra->'bf_fire')) filter (where event = 'study_start') fire_min,
        max(halftime._num(extra->'bf_rating')) filter (where event = 'study_start') rating,
        max(halftime._num(extra->'sleep_h')) filter (where event = 'study_start') sleep_h,
        max(halftime._num(extra->'bf_t_after')) filter (where event = 'study_end') t_end,
        max(halftime._num(extra->'bf_t_after')) filter (where event = 'study_checkin') t_check,
        bool_or(extra->>'by_timing' = 'true') filter (where event = 'study_checkin') by_timing,
        max(halftime._num(extra->'timing')) filter (where event = 'study_checkin') timing,
        max(extra->>'place') filter (where event = 'study_checkin') place,
        bool_or(halftime._num(extra->'bf_not_now') > 0 or extra->>'bf_not_now' = 'true') filter (where event = 'study_end') not_now,
        bool_or(extra->>'bf_self_early' = 'true') filter (where event = 'study_end') self_early,
        max(halftime._num(extra->'minutes')) filter (where event = 'study_end') minutes,
        count(*) filter (where event = 'study_suggest') suggested,
        count(*) filter (where event = 'study_response' and value = 'take') taken,
        bool_or(event = 'study_end') ended
      from ev group by 1, 2),
    ok as (select * from s where started is not null and arm = 'halftime' and (tests or not coalesce(qa, false)))
    select jsonb_build_object(
      'sessions', coalesce((select jsonb_agg(jsonb_build_object('study', sid, 'who', coalesce(person, 'v:' || visitor), 'started', started, 'rule', rule,
          'qa', coalesce(qa, false), 't', t_start, 't_after', coalesce(t_check, t_end), 'by_timing', coalesce(by_timing, false), 'timing', timing, 'place', place,
          'not_now', coalesce(not_now, false), 'self_early', coalesce(self_early, false), 'minutes', minutes, 'suggested', suggested, 'taken', taken,
          'ended', ended, 'fire_min', fire_min, 'rating', rating, 'sleep_h', sleep_h) order by started)
        from (select * from ok order by started desc limit 3000) t), '[]'),
      'people', (select count(distinct coalesce(person, 'v:' || visitor)) from ok)
    ) into res;

  elsif p_view = 'eda' then
    with ev as (
      select received_at, visitor, coalesce(person, 'v:' || visitor) who, person, client, device, os, browser, event, value, page, extra
      from halftime.events where received_at >= since and (tests or not test)),
    st as (select distinct on (coalesce(extra->>'study', visitor || received_at::text)) * from ev
           where event = 'study_start' and (tests or extra->>'qa' is distinct from 'true')
           order by coalesce(extra->>'study', visitor || received_at::text), received_at),
    en as (select distinct on (coalesce(extra->>'study', visitor || received_at::text)) * from ev
           where event = 'study_end' and (tests or extra->>'qa' is distinct from 'true')
           order by coalesce(extra->>'study', visitor || received_at::text), received_at desc),
    fu as (select who, bool_or(page like '/v2%' or page in ('/app', '/start') or client like 'mac%') opened,
             bool_or(event = 'consent_study' and value = 'agree') agreed,
             bool_or(event = 'study_checkin') checkin, bool_or(event = 'study_sus') sus
           from ev group by who),
    fs as (select fu.*, exists (select 1 from st where st.who = fu.who) started, exists (select 1 from en where en.who = fu.who) ended from fu),
    pp as (select distinct on (who) who, client, device, os, browser from ev order by who, received_at desc)
    select jsonb_build_object(
      'people', (select count(distinct who) from ev),
      'signed_in', (select count(distinct person) from ev where person is not null),
      'events', (select count(*) from ev),
      'sessions', (select count(*) from st),
      'ended', (select count(*) from en),
      'days', coalesce((select jsonb_agg(jsonb_build_array(d, p, coalesce(s, 0)) order by d) from (
          select a.d, a.p, b.s from (select (received_at at time zone 'America/New_York')::date d, count(distinct who) p from ev group by 1) a
          left join (select (received_at at time zone 'America/New_York')::date d, count(*) s from st group by 1) b using (d)) t), '[]'),
      'clients', coalesce((select jsonb_agg(jsonb_build_array(k, c) order by c desc) from (
          select case when client like 'mac%' then 'Mac app' when client = 'pwa' then 'Home Screen app' when client = 'web' then 'Browser' when client is null then 'Not recorded' else client end k,
            count(*) c from pp group by 1) t), '[]'),
      'os', coalesce((select jsonb_agg(jsonb_build_array(coalesce(os, 'Not recorded'), c) order by c desc) from (select os, count(*) c from pp group by 1) t), '[]'),
      'browsers', coalesce((select jsonb_agg(jsonb_build_array(coalesce(browser, 'Not recorded'), c) order by c desc) from (select browser, count(*) c from pp group by 1) t), '[]'),
      'devices', coalesce((select jsonb_agg(jsonb_build_array(coalesce(device, 'Not recorded'), c) order by c desc) from (select device, count(*) c from pp group by 1) t), '[]'),
      'arms', coalesce((select jsonb_agg(jsonb_build_array(k, c) order by c desc) from (select coalesce(extra->>'arm', value, 'unknown') k, count(*) c from st group by 1) t), '[]'),
      'sleep', coalesce((select jsonb_agg(jsonb_build_array(k, c) order by c desc) from (select coalesce(extra->>'sleep_src', 'none') k, count(*) c from st group by 1) t), '[]'),
      'bands', coalesce((select jsonb_agg(jsonb_build_array(k, c) order by c desc) from (
          select k, count(*) c from (select distinct on (who) who, coalesce(nullif(extra->>'band', ''), 'none') k from st order by who, received_at desc) l group by k) t), '[]'),
      'ratings', coalesce((select jsonb_agg(jsonb_build_array(k, c) order by k) from (select coalesce(extra->>'bf_rating', 'not rated') k, count(*) c from st where extra->>'arm' = 'halftime' group by 1) t), '[]'),
      'lengths', coalesce((select jsonb_agg(jsonb_build_array(b, c) order by b) from (
          select least(6, floor(halftime._num(extra->'minutes') / 15))::int b, count(*) c from en where halftime._num(extra->'minutes') is not null group by 1) t), '[]'),
      'hours', coalesce((select jsonb_agg(jsonb_build_array(h, c) order by h) from (
          select extract(hour from received_at at time zone 'America/New_York')::int h, count(*) c from st group by 1) t), '[]'),
      'consent', coalesce((select jsonb_agg(jsonb_build_array(value, c) order by c desc) from (
          select value, count(*) c from (select distinct on (who) who, value from ev where event = 'consent_study' and value is not null order by who, received_at desc) l group by value) t), '[]'),
      'steps', jsonb_build_array(
          jsonb_build_array('Opened the app', (select count(*) from fs where opened)),
          jsonb_build_array('Agreed to the study', (select count(*) from fs where opened and agreed)),
          jsonb_build_array('Started a session', (select count(*) from fs where opened and agreed and started)),
          jsonb_build_array('Ended a session', (select count(*) from fs where opened and agreed and started and ended)),
          jsonb_build_array('Answered a check-in', (select count(*) from fs where opened and agreed and started and ended and checkin)),
          jsonb_build_array('Did the SUS survey', (select count(*) from fs where opened and agreed and started and ended and checkin and sus)))
    ) into res;
  else
    return jsonb_build_object('error', 'unknown view');
  end if;
  return coalesce(res, '{}'::jsonb);
end $$;

revoke all on function public.halftime_admin_eval(text, text, jsonb) from public, anon, authenticated;
grant execute on function public.halftime_admin_eval(text, text, jsonb) to anon;

-- ---------------------------------------------------------------- admin: issues, people and the /v2 journey (2026-12-01)
-- p_view: issues {status} · issue {id} · people {range, tests} · person {id} · journey {range, tests}
-- A person is the coded Google login (p_…), or "v:" + the browser's visitor id for events from before sign-in.
create or replace function public.halftime_admin_insight(p_token text, p_view text, p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare
  u text := halftime._who(p_token);
  rng text := coalesce(p_args->>'range', '7d');
  since timestamptz := case rng when 'live' then now() - interval '30 minutes' when 'today' then date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York'
                                when '24h' then now() - interval '24 hours' when '7d' then now() - interval '7 days' else '-infinity'::timestamptz end;
  tests boolean := coalesce((p_args->>'tests')::boolean, false);
  want text := left(coalesce(p_args->>'id', ''), 80); -- the person asked for (p_… or v:…)
  res jsonb;
begin
  if u is null then return jsonb_build_object('error', 'auth'); end if;

  if p_view = 'issues' then
    -- the backlog ignores the time range: an open problem stays on the list until it's fixed or ignored
    select jsonb_build_object(
      'counts', coalesce((select jsonb_object_agg(status, c) from (select status, count(*) c from halftime.issues where tests or not test group by status) t), '{}'),
      'list', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'where', where_, 'first', first_seen, 'last', last_seen,
          'count', count, 'people', cardinality(people), 'status', status, 'note', note, 'reopened', reopened, 'fixed_at', fixed_at, 'fixed_by', fixed_by) order by last_seen desc)
        from (select * from halftime.issues where (tests or not test)
              and (coalesce(p_args->>'status', 'open') = 'all' or status = coalesce(p_args->>'status', 'open')) order by last_seen desc limit 300) i), '[]')
    ) into res;

  elsif p_view = 'issue' then
    -- the issue, its latest occurrences, and for each the 15 things that person did just before it
    select jsonb_build_object('issue', to_jsonb(i),
      'occurrences', coalesce((select jsonb_agg(o order by (o->>'id')::bigint desc) from (
          select jsonb_build_object('id', e.id, 'at', e.received_at, 'who', coalesce(e.person, 'v:' || e.visitor), 'session', e.session, 'client', e.client,
                 'device', concat_ws(' · ', e.device, e.os, e.browser), 'viewport', e.viewport, 'place', concat_ws(', ', e.city, e.country), 'where', concat_ws(' · ', e.page, e.state),
                 'value', e.value, 'target', e.target, 'extra', e.extra,
                 'trail', (select coalesce(jsonb_agg(jsonb_build_object('at', b.received_at, 'event', b.event, 'state', b.state, 'target', b.target, 'value', b.value, 'dwell', b.dwell) order by b.id), '[]')
                           from (select * from halftime.events b where b.session = e.session and b.id < e.id and b.event not in ('movement', 'hb', 'scroll', 'scroll_depth', 'attention')
                                 order by b.id desc limit 15) b)) o
          from halftime.events e
          where e.event = i.event and e.received_at between i.first_seen - interval '1 second' and i.last_seen + interval '1 second'
            and halftime._issue(e.id, e.event, e.value, e.target, e.page, e.state, e.extra)->>'fp' = i.fp
          order by e.id desc limit 10) x), '[]'))
    into res from halftime.issues i where i.id = (case when p_args->>'id' ~ '^[0-9]{1,18}$' then (p_args->>'id')::bigint end);

  elsif p_view = 'people' then
    with e as (select * from halftime.events where received_at >= since and (tests or not test) and visitor not in ('server', 'deleted')),
    p as (
      select coalesce(person, 'v:' || visitor) pid, min(received_at) first, max(received_at) last, count(*) events,
        count(distinct session) visits, count(distinct visitor) browsers,
        coalesce(array_agg(distinct client) filter (where client is not null), '{}') clients,
        array_agg(distinct concat_ws(' · ', device, os, browser)) devices,
        count(distinct date_trunc('minute', received_at)) filter (where event not in ('hb', 'idle')) active_min,
        count(*) filter (where event = 'study_start') studies,
        count(*) filter (where event = 'study_suggest') suggested,
        count(*) filter (where event = 'study_response' and value = 'take') taken,
        count(*) filter (where event = 'study_response' and value = 'keep') not_now,
        count(*) filter (where event in ('js_error', 'api_error')) errors,
        count(*) filter (where event in ('rage_tap', 'dead_tap')) friction,
        count(*) filter (where event = 'feedback' or (event = 'study_response' and value = 'wrong')) reports,
        (array_agg(value order by received_at desc) filter (where event = 'band'))[1] tracker,
        (array_agg(state order by received_at desc) filter (where event = 'screen_view'))[1] last_screen,
        (array_agg(concat_ws(', ', city, country) order by received_at desc) filter (where city is not null))[1] place
      from e group by 1)
    select coalesce(jsonb_agg(to_jsonb(p) order by p.last desc), '[]') into res from (select * from p order by last desc limit 500) p;

  elsif p_view = 'person' then
    with e as (select * from halftime.events where (person = want or 'v:' || visitor = want) and (tests or not test))
    select jsonb_build_object(
      'id', want,
      'summary', (select jsonb_build_object('first', min(received_at), 'last', max(received_at), 'events', count(*), 'visits', count(distinct session),
          'clients', coalesce(array_agg(distinct client) filter (where client is not null), '{}'), 'devices', array_agg(distinct concat_ws(' · ', device, os, browser)),
          'viewports', array_agg(distinct viewport) filter (where viewport is not null), 'places', array_agg(distinct concat_ws(', ', city, region, country)) filter (where city is not null),
          'active_min', count(distinct date_trunc('minute', received_at)) filter (where event not in ('hb', 'idle')),
          'studies', count(*) filter (where event = 'study_start'), 'taken', count(*) filter (where event = 'study_response' and value = 'take'),
          'not_now', count(*) filter (where event = 'study_response' and value = 'keep'),
          'tracker', (array_agg(value order by received_at desc) filter (where event = 'band'))[1]) from e),
      -- each visit (an app or tab session): when, on what, and the screens in order with the time on each
      'visits', coalesce((select jsonb_agg(v order by v->>'start' desc) from (
          select jsonb_build_object('session', session, 'start', min(received_at), 'end', max(received_at), 'events', count(*),
                 'client', max(client), 'device', max(concat_ws(' · ', device, os, browser)), 'viewport', max(viewport), 'place', max(concat_ws(', ', city, country)),
                 'problems', count(*) filter (where halftime._issue(id, event, value, target, page, state, extra) is not null),
                 'screens', coalesce(jsonb_agg(jsonb_build_array(value, dwell) order by id) filter (where event = 'screen_leave'), '[]')) v
          from e group by session order by min(received_at) desc limit 60) t), '[]'),
      'events', coalesce((select jsonb_agg(x order by (x->>'id')::bigint desc) from (
          select jsonb_build_object('id', id, 'at', received_at, 'session', session, 'event', event, 'page', page, 'state', state, 'target', target, 'value', value,
                 'x', x, 'y', y, 'scroll', scroll, 'dwell', dwell, 'client', client, 'device', device, 'os', os, 'browser', browser, 'viewport', viewport,
                 'extra', case when event = 'movement' then null else extra end) x
          from e order by id desc limit 1500) t), '[]'),
      'issues', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'title', title, 'status', status, 'last', last_seen, 'count', count) order by last_seen desc)
          from halftime.issues where want = any(people) or substr(want, 3) = any(people)), '[]')
    ) into res;

  elsif p_view = 'journey' then
    -- /v2 from "Agree and join" to the survey: who reached each step, how long it took, and where people stopped
    with e as (select * from halftime.events where received_at >= since and (tests or not test) and visitor not in ('server', 'deleted')),
    p as (
      select coalesce(person, 'v:' || visitor) pid,
        min(received_at) filter (where event = 'consent_study' and value = 'agree') s1,
        min(received_at) filter (where event = 'band') s2,
        coalesce(min(received_at) filter (where event in ('whoop_connect', 'fitbit_connect') and value = 'connected'),
                 min(received_at) filter (where event = 'band' and value = 'none')) s3,
        min(received_at) filter (where event = 'study_start') s4,
        min(received_at) filter (where event = 'study_suggest') s5,
        min(received_at) filter (where (event = 'study_response' and value = 'take') or (event = 'study_break' and value not in ('end', 'away_was_study'))) s6,
        min(received_at) filter (where event = 'study_feedback') s7,
        min(received_at) filter (where event = 'study_checkin') s8,
        (array_agg(received_at order by received_at) filter (where event = 'study_start'))[3] s9,
        min(received_at) filter (where event = 'study_sus') s10,
        max(received_at) last,
        (array_agg(state order by received_at desc) filter (where event = 'screen_view'))[1] last_screen
      from e group by 1),
    j as (select * from p where s1 is not null),
    steps as (select * from (values (1, 'Agreed and joined'), (2, 'Answered the tracker question'), (3, 'Connected a tracker (or chose none)'), (4, 'Started a first session'),
                                     (5, 'Got a first break suggestion'), (6, 'Took a first break'), (7, 'Answered after a break'), (8, 'Did a check-in'),
                                     (9, 'Reached 3 sessions'), (10, 'Did the survey')) v(n, label)),
    reach as (select j.pid, n, case n when 1 then s1 when 2 then s2 when 3 then s3 when 4 then s4 when 5 then s5 when 6 then s6 when 7 then s7 when 8 then s8 when 9 then s9 else s10 end at, s1
              from j cross join steps)
    select jsonb_build_object(
      'people', (select count(*) from j),
      'steps', coalesce((select jsonb_agg(jsonb_build_object('n', s.n, 'label', s.label, 'people', (select count(*) from reach r where r.n = s.n and r.at is not null),
            'median_min', (select round((percentile_cont(0.5) within group (order by extract(epoch from r.at - r.s1) / 60))::numeric, 1) from reach r where r.n = s.n and r.at is not null))
          order by s.n) from steps s), '[]'),
      'stopped', coalesce((select jsonb_agg(x order by x->>'last' desc) from (
          select jsonb_build_object('pid', j.pid, 'last', j.last, 'last_screen', last_screen,
                 'step', (select max(r.n) from reach r where r.pid = j.pid and r.at is not null and not exists (select 1 from reach q where q.pid = j.pid and q.n < r.n and q.at is null))) x
          from j order by last desc limit 200) t), '[]')
    ) into res;

  else
    return jsonb_build_object('error', 'unknown view');
  end if;
  return coalesce(res, '{}'::jsonb);
end $$;

-- mark an issue fixed (it reopens by itself if it happens again), ignored, or open, with an optional note
create or replace function public.halftime_admin_issue_set(p_token text, p_id bigint, p_status text, p_note text default null) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare u text := halftime._who(p_token);
begin
  if u is null then return jsonb_build_object('error', 'auth'); end if;
  if p_status not in ('open', 'fixed', 'ignored') then return jsonb_build_object('ok', false, 'error', 'status'); end if;
  update halftime.issues set status = p_status, note = coalesce(nullif(left(p_note, 500), ''), note),
    fixed_at = case when p_status = 'fixed' then now() end, fixed_by = case when p_status = 'fixed' then u end
  where id = p_id;
  return jsonb_build_object('ok', found);
end $$;

revoke all on function public.halftime_admin_insight(text, text, jsonb), public.halftime_admin_issue_set(text, bigint, text, text),
  halftime._issue(bigint, text, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.halftime_admin_insight(text, text, jsonb), public.halftime_admin_issue_set(text, bigint, text, text) to anon;

-- ================================================================ access requests (added 2026-12-01)
-- "Request access" on the landing page and the sign-in screen: someone asks to join the test with the Google email
-- they'll sign in with, which tracker they have, and (optionally) the tracker account's email and a note. The team
-- reads them in /admin → Requests, adds the email to Google's test-user list (and WHOOP if needed), and marks it added.
-- One row per email (asking again updates it). The IP is kept only to stop one place sending many requests.
create table if not exists halftime.access_requests (
  id bigint generated always as identity primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  email text not null,
  tracker text not null default 'none',          -- whoop | fitbit | none
  tracker_email text,                             -- the WHOOP or Fitbit account's email, if different
  note text,
  source text,                                    -- landing | signin | app
  ip text,
  status text not null default 'new'             -- new | added | declined
);
create unique index if not exists access_requests_email on halftime.access_requests (lower(email));
create index if not exists access_requests_time on halftime.access_requests (created_at desc);
alter table halftime.access_requests enable row level security;

create or replace function public.halftime_request(p jsonb) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare
  e text := lower(btrim(coalesce(p->>'email', '')));
  te text := nullif(lower(btrim(coalesce(p->>'tracker_email', ''))), '');
  t text := coalesce(p->>'tracker', 'none');
  v_ip text := left(coalesce(p->>'ip', ''), 64);
  n int;
begin
  if length(e) > 200 or e !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then return jsonb_build_object('ok', false, 'error', 'email'); end if;
  if te is not null and (length(te) > 200 or te !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$') then te := null; end if;
  if t not in ('whoop', 'fitbit', 'none') then t := 'none'; end if;
  -- one place can't flood it: at most 10 requests an hour from one IP
  select count(*) into n from halftime.access_requests where v_ip <> '' and access_requests.ip = v_ip and updated_at > now() - interval '1 hour';
  if n >= 10 then return jsonb_build_object('ok', false, 'error', 'busy'); end if;
  insert into halftime.access_requests as r (email, tracker, tracker_email, note, source, ip)
  values (e, t, te, left(nullif(btrim(coalesce(p->>'note', '')), ''), 500), left(coalesce(p->>'source', ''), 20), v_ip)
  on conflict (lower(email)) do update set tracker = excluded.tracker, tracker_email = coalesce(excluded.tracker_email, r.tracker_email),
    note = coalesce(excluded.note, r.note), source = excluded.source, ip = excluded.ip, updated_at = now();
  return jsonb_build_object('ok', true);
end $$;

-- /admin → Requests: the list, newest first, and (with p_args.set = {id, status}) marking one added or declined
create or replace function public.halftime_admin_requests(p_token text, p_args jsonb default '{}') returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare u text := halftime._who(p_token);
begin
  if u is null then return jsonb_build_object('error', 'auth'); end if;
  if p_args ? 'set' and (p_args->'set'->>'status') in ('new', 'added', 'declined') then
    update halftime.access_requests set status = p_args->'set'->>'status', updated_at = now() where id = (p_args->'set'->>'id')::bigint;
  end if;
  return jsonb_build_object(
    'counts', (select jsonb_build_object('new', count(*) filter (where status = 'new'), 'added', count(*) filter (where status = 'added'), 'declined', count(*) filter (where status = 'declined')) from halftime.access_requests),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'at', created_at, 'updated', updated_at, 'email', email, 'tracker', tracker,
               'tracker_email', tracker_email, 'note', note, 'source', source, 'status', status) order by (status = 'new') desc, updated_at desc), '[]')
             from (select * from halftime.access_requests order by updated_at desc limit 500) x),
    -- Mac installs (2026-12-01): site/mac/install.sh sends mac_install started → ok | failed {step}, one random id per run
    'installs', (with r as (
        select visitor run, min(received_at) at, bool_or(value = 'ok') ok, bool_or(value = 'failed') failed,
          max(extra->>'step') filter (where value = 'failed') step, max(extra->>'macos') macos, max(extra->>'arch') arch,
          bool_or((extra->>'update')::boolean) is_update, max(concat_ws(', ', city, country)) place
        from halftime.events where event = 'mac_install' and not test group by visitor)
      select jsonb_build_object('runs', count(*), 'ok', count(*) filter (where ok), 'failed', count(*) filter (where failed and not ok),
        'stopped', count(*) filter (where not ok and not failed), 'new', count(*) filter (where ok and not is_update), 'updates', count(*) filter (where ok and is_update),
        'recent', coalesce((select jsonb_agg(jsonb_build_object('at', at, 'result', case when ok then 'ok' when failed then 'failed' else 'stopped' end, 'step', step,
            'macos', macos, 'arch', arch, 'update', is_update, 'place', place) order by at desc) from (select * from r order by at desc limit 100) x), '[]'))
      from r));
end $$;

revoke all on function public.halftime_request(jsonb), public.halftime_admin_requests(text, jsonb) from public, anon, authenticated;
grant execute on function public.halftime_request(jsonb), public.halftime_admin_requests(text, jsonb) to anon;


-- ================================================================ 2026-12-01 · raghavan-feedback (run this section once)
-- Decided by Raghavan with the team (20-decisions/adr-002…005). Safe to run again.

-- ---------------------------------------------------------------- C1: no location
-- /api/collect no longer reads Vercel's place headers. This empties what was stored before, and a trigger keeps the
-- columns empty even if an old copy of the site sends them. The IP address stays, for spam and abuse limits only.
update halftime.events set country = null, region = null, city = null where country is not null or region is not null or city is not null;
create or replace function halftime._no_place() returns trigger language plpgsql as $$
begin new.country := null; new.region := null; new.city := null; return new; end $$;
drop trigger if exists events_no_place on halftime.events;
create trigger events_no_place before insert or update on halftime.events for each row execute function halftime._no_place();

-- ---------------------------------------------------------------- C6: accounts (profiles)
-- One row per signed-in person who agreed to share (consent v5): the coded id (_person.js), display name, email, consent and settings. Only Halftime's
-- server functions can read or write it: the table is in the locked halftime schema, and the two writer functions
-- below check a server key that lives only in Vercel (HALFTIME_DB_KEY) and, hashed, in halftime.server_keys.
create table if not exists halftime.profiles (
  person      text primary key check (person ~ '^p_[0-9a-f]{20}$'),
  name        text,
  email       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  consent_v   int,
  consent     text check (consent in ('agree', 'decline')),
  consent_at  timestamptz,
  settings    jsonb not null default '{}'
);
alter table halftime.profiles enable row level security; -- no policies: nothing outside these functions can touch it
create table if not exists halftime.server_keys (id int primary key default 1 check (id = 1), key_hash text not null, set_at timestamptz not null default now());
alter table halftime.server_keys enable row level security;

-- Run once in the SQL editor with a long random value, and put the same value in Vercel as HALFTIME_DB_KEY.
-- Not callable from the website (revoked below).
create or replace function public.halftime_server_key_set(p_key text) returns void
language plpgsql security definer set search_path = halftime, public, extensions as $$
begin
  if length(coalesce(p_key, '')) < 32 then raise exception 'use at least 32 characters'; end if;
  insert into halftime.server_keys (id, key_hash) values (1, crypt(p_key, gen_salt('bf'))) on conflict (id) do update set key_hash = excluded.key_hash, set_at = now();
end $$;
create or replace function halftime._server_ok(p_key text) returns boolean
language sql stable security definer set search_path = halftime, public, extensions as $$
  select exists (select 1 from halftime.server_keys where key_hash = crypt(coalesce(p_key, ''), key_hash)) $$;

-- /api/me on sign-in and when settings change. p = { person, name, email, consent_v, consent, consent_at, settings }
create or replace function public.halftime_profile_save(p_key text, p jsonb) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare pid text := halftime._s(p->'person', 40);
begin
  if not halftime._server_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'key'); end if;
  if pid is null or pid !~ '^p_[0-9a-f]{20}$' then return jsonb_build_object('ok', false, 'error', 'person'); end if;
  insert into halftime.profiles (person, name, email, consent_v, consent, consent_at, settings)
  values (pid, halftime._s(p->'name', 120), lower(halftime._s(p->'email', 200)), (p->>'consent_v')::int,
          nullif(halftime._s(p->'consent', 10), ''), halftime._ts(halftime._s(p->'consent_at', 40)),
          case when jsonb_typeof(p->'settings') = 'object' and length((p->'settings')::text) < 4000 then p->'settings' else '{}' end)
  on conflict (person) do update set
    name = coalesce(excluded.name, profiles.name), email = coalesce(excluded.email, profiles.email), updated_at = now(),
    consent_v = coalesce(excluded.consent_v, profiles.consent_v), consent = coalesce(excluded.consent, profiles.consent),
    consent_at = coalesce(excluded.consent_at, profiles.consent_at),
    settings = case when p ? 'settings' then excluded.settings else profiles.settings end;
  return jsonb_build_object('ok', true);
end $$;
create or replace function public.halftime_profile_get(p_key text, p_person text) returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  select case when not halftime._server_ok(p_key) then jsonb_build_object('ok', false, 'error', 'key')
    else coalesce((select jsonb_build_object('ok', true, 'consent_v', consent_v, 'consent', consent, 'consent_at', consent_at, 'settings', settings, 'created', created_at)
      from halftime.profiles where person = p_person), jsonb_build_object('ok', true, 'missing', true)) end $$;

-- /api/me?op=unshare: sharing turned off, so the profile goes (settings stay on the person's device)
create or replace function public.halftime_profile_delete(p_key text, p_person text) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
begin
  if not halftime._server_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'key'); end if;
  delete from halftime.profiles where person = p_person;
  return jsonb_build_object('ok', true);
end $$;

-- /admin: names and emails next to the coded ids, for signed-in admins only
create or replace function public.halftime_admin_profiles(p_token text) returns jsonb
language plpgsql stable security definer set search_path = halftime, public, extensions as $$
begin
  if halftime._who(p_token) is null then return jsonb_build_object('error', 'auth'); end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('person', person, 'name', name, 'email', email, 'created', created_at, 'consent_v', consent_v, 'consent', consent) order by created_at desc) from halftime.profiles), '[]'));
end $$;

-- "Delete my data" also deletes the profile row (same signature as before, so /api/forget is unchanged)
create or replace function public.halftime_forget(p_visitor text, p_person text default null) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare n int; np int := 0;
begin
  if p_visitor is null or length(p_visitor) < 16 then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  if p_person is not null and p_person !~ '^p_[0-9a-f]{20}$' then p_person := null; end if;
  delete from halftime.push_jobs where visitor = p_visitor;
  delete from halftime.push_subs where visitor = p_visitor;
  delete from halftime.events where visitor = p_visitor or (p_person is not null and person = p_person);
  get diagnostics n = row_count;
  if p_person is not null then delete from halftime.profiles where person = p_person; get diagnostics np = row_count; end if;
  delete from halftime.issues where kind = 'report' and people <@ array_remove(array[p_visitor, p_person], null);
  update halftime.issues set people = array_remove(array_remove(people, p_visitor), p_person)
    where people && array_remove(array[p_visitor, p_person], null);
  if n + np > 0 then insert into halftime.events (visitor, event, value) values ('deleted', 'data_deleted', (n + np)::text); end if;
  return jsonb_build_object('ok', true, 'deleted', n, 'profile', np > 0);
end $$;

revoke all on function public.halftime_server_key_set(text), public.halftime_profile_save(text, jsonb), public.halftime_profile_get(text, text),
  public.halftime_profile_delete(text, text), public.halftime_admin_profiles(text), public.halftime_forget(text, text) from public, anon, authenticated;
grant execute on function public.halftime_profile_save(text, jsonb), public.halftime_profile_get(text, text), public.halftime_profile_delete(text, text),
  public.halftime_admin_profiles(text), public.halftime_forget(text, text) to anon;
-- (halftime_server_key_set stays callable only from the SQL editor)


-- ================================================================ 2026-12-05 · community (run this section once)
-- Usernames, the community chat and the leaderboard (Raghavan's system design; 20-decisions/adr-007). Every function
-- checks the server key (halftime._server_ok, from the 2026-12-01 section), so only Halftime's server can use them.

-- ---------------------------------------------------------------- usernames
create table if not exists halftime.members (
  person     text primary key check (person ~ '^p_[0-9a-f]{20}$'),
  username   text not null check (username ~ '^[a-z0-9_]{3,20}$'),
  created_at timestamptz not null default now()
);
create unique index if not exists members_username on halftime.members (lower(username));
alter table halftime.members enable row level security;

create or replace function public.halftime_member_get(p_key text, p_person text) returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  select case when not halftime._server_ok(p_key) then jsonb_build_object('ok', false, 'error', 'key')
    else jsonb_build_object('ok', true, 'username', (select username from halftime.members where person = p_person)) end $$;

create or replace function public.halftime_member_set(p_key text, p_person text, p_username text) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
begin
  if not halftime._server_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'key'); end if;
  if p_person !~ '^p_[0-9a-f]{20}$' or p_username !~ '^[a-z0-9_]{3,20}$' then return jsonb_build_object('ok', false, 'error', 'format'); end if;
  if exists (select 1 from halftime.members where lower(username) = lower(p_username) and person <> p_person) then
    return jsonb_build_object('ok', false, 'error', 'taken'); end if;
  insert into halftime.members (person, username) values (p_person, p_username)
    on conflict (person) do update set username = excluded.username;
  update halftime.chat set username = p_username where person = p_person; -- your old messages follow your new name
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- community chat: kept, one message an hour
create table if not exists halftime.chat (
  id         bigint generated always as identity primary key,
  person     text not null,
  username   text not null,
  body       text not null check (length(body) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists chat_time on halftime.chat (created_at desc);
create index if not exists chat_person on halftime.chat (person, created_at desc);
alter table halftime.chat enable row level security;
-- the daily AI review (/api/review) hides, never deletes: the message stays, marked hidden, with why
alter table halftime.chat add column if not exists hidden boolean not null default false;
alter table halftime.chat add column if not exists hidden_why text;

create or replace function public.halftime_chat_list(p_key text, p_limit int default 150) returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  select case when not halftime._server_ok(p_key) then jsonb_build_object('ok', false, 'error', 'key')
    else jsonb_build_object('ok', true, 'messages', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'username', username, 'body', body, 'at', created_at) order by id)
      from (select * from halftime.chat where not hidden order by id desc limit least(greatest(p_limit, 1), 300)) t), '[]')) end $$;

-- the daily review: the last 24 hours (hidden ones too, so a pattern is seen whole), and where its result goes
create or replace function public.halftime_chat_review_list(p_key text) returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  select case when not halftime._server_ok(p_key) then jsonb_build_object('ok', false, 'error', 'key')
    else jsonb_build_object('ok', true, 'messages', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'username', username, 'body', body, 'at', created_at) order by id)
      from halftime.chat where created_at > now() - interval '24 hours'), '[]')) end $$;
-- p_hide = [{id, why}]; one issue a day in /admin → Issues (kind "review")
create or replace function public.halftime_chat_review_save(p_key text, p_hide jsonb, p_title text, p_note text) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare v_day text := to_char(now() at time zone 'America/New_York', 'YYYY-MM-DD');
begin
  if not halftime._server_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'key'); end if;
  update halftime.chat c set hidden = true, hidden_why = left(h->>'why', 40)
    from jsonb_array_elements(case when jsonb_typeof(p_hide) = 'array' then p_hide else '[]' end) h where c.id = (h->>'id')::bigint;
  insert into halftime.issues (fp, kind, title, where_, event, count, note)
    values ('chat_review:' || v_day, 'review', left(p_title, 200), 'community chat', 'chat_review', 1, left(p_note, 3000))
    on conflict (fp) do update set title = excluded.title, note = excluded.note, last_seen = now(), count = halftime.issues.count + 1;
  return jsonb_build_object('ok', true);
end $$;

-- seconds until this person may post again (0 = now)
create or replace function public.halftime_chat_wait(p_key text, p_person text) returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  select case when not halftime._server_ok(p_key) then jsonb_build_object('ok', false, 'error', 'key')
    when not exists (select 1 from halftime.members where person = p_person) then jsonb_build_object('ok', false, 'error', 'no_username')
    else jsonb_build_object('ok', true, 'wait', greatest(0, ceil(extract(epoch from (
      (select max(created_at) from halftime.chat where person = p_person) + interval '1 hour' - now())))::int)) end $$;

create or replace function public.halftime_chat_post(p_key text, p_person text, p_body text) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare u text; last timestamptz;
begin
  if not halftime._server_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'key'); end if;
  select username into u from halftime.members where person = p_person;
  if u is null then return jsonb_build_object('ok', false, 'error', 'no_username'); end if;
  perform pg_advisory_xact_lock(hashtext('halftime_chat:' || p_person)); -- two posts at once can't both slip through
  select max(created_at) into last from halftime.chat where person = p_person;
  if last is not null and last > now() - interval '1 hour' then
    return jsonb_build_object('ok', false, 'error', 'wait', 'wait', ceil(extract(epoch from (last + interval '1 hour' - now())))::int); end if;
  insert into halftime.chat (person, username, body) values (p_person, u, left(p_body, 500));
  return jsonb_build_object('ok', true);
end $$;

-- ---------------------------------------------------------------- leaderboard: study per person and New York day
-- From study_end events of people who share (only they send events) and have a username; test and sped-up runs left
-- out. Halftime sessions only: minutes typed as "studied outside Halftime" are never in study_end.
create or replace function public.halftime_board_days(p_key text) returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  select case when not halftime._server_ok(p_key) then jsonb_build_object('ok', false, 'error', 'key')
    else jsonb_build_object('ok', true, 'rows', coalesce((select jsonb_agg(jsonb_build_object('person', person, 'username', username, 'day', d, 'minutes', minutes, 'taken', taken)) from (
      select e.person, m.username, to_char(e.received_at at time zone 'America/New_York', 'YYYY-MM-DD') as d,
             sum(least(greatest(coalesce(halftime._num(e.extra->'minutes'), 0), 0), 600)) minutes,
             sum(least(greatest(coalesce(halftime._num(e.extra->'taken'), 0), 0), 20)) taken
      from halftime.events e join halftime.members m on m.person = e.person
      where e.event = 'study_end' and not e.test and coalesce(e.extra->>'qa', 'false') <> 'true' and coalesce(e.extra->>'ended', '') <> 'discard'
        and e.received_at > now() - interval '400 days'
      group by 1, 2, 3) t), '[]')) end $$;

-- "Delete my data" also removes your username and your messages
create or replace function public.halftime_forget(p_visitor text, p_person text default null) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare n int; np int := 0;
begin
  if p_visitor is null or length(p_visitor) < 16 then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  if p_person is not null and p_person !~ '^p_[0-9a-f]{20}$' then p_person := null; end if;
  delete from halftime.push_jobs where visitor = p_visitor;
  delete from halftime.push_subs where visitor = p_visitor;
  delete from halftime.events where visitor = p_visitor or (p_person is not null and person = p_person);
  get diagnostics n = row_count;
  if p_person is not null then
    delete from halftime.profiles where person = p_person; get diagnostics np = row_count;
    delete from halftime.chat where person = p_person;
    delete from halftime.members where person = p_person;
  end if;
  delete from halftime.issues where kind = 'report' and people <@ array_remove(array[p_visitor, p_person], null);
  update halftime.issues set people = array_remove(array_remove(people, p_visitor), p_person)
    where people && array_remove(array[p_visitor, p_person], null);
  if n + np > 0 then insert into halftime.events (visitor, event, value) values ('deleted', 'data_deleted', (n + np)::text); end if;
  return jsonb_build_object('ok', true, 'deleted', n, 'profile', np > 0);
end $$;

-- /admin: usernames next to names (admins only)
create or replace function public.halftime_admin_profiles(p_token text) returns jsonb
language plpgsql stable security definer set search_path = halftime, public, extensions as $$
begin
  if halftime._who(p_token) is null then return jsonb_build_object('error', 'auth'); end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg(jsonb_build_object('person', coalesce(p.person, m.person), 'name', p.name, 'email', p.email, 'username', m.username,
      'created', coalesce(p.created_at, m.created_at), 'consent_v', p.consent_v, 'consent', p.consent) order by coalesce(p.created_at, m.created_at) desc)
    from halftime.profiles p full join halftime.members m on m.person = p.person), '[]'));
end $$;

revoke all on function public.halftime_member_get(text, text), public.halftime_member_set(text, text, text), public.halftime_chat_list(text, int),
  public.halftime_chat_wait(text, text), public.halftime_chat_post(text, text, text), public.halftime_board_days(text),
  public.halftime_forget(text, text), public.halftime_admin_profiles(text), public.halftime_chat_review_list(text), public.halftime_chat_review_save(text, jsonb, text, text) from public, anon, authenticated;
grant execute on function public.halftime_member_get(text, text), public.halftime_member_set(text, text, text), public.halftime_chat_list(text, int),
  public.halftime_chat_wait(text, text), public.halftime_chat_post(text, text, text), public.halftime_board_days(text),
  public.halftime_forget(text, text), public.halftime_admin_profiles(text), public.halftime_chat_review_list(text), public.halftime_chat_review_save(text, jsonb, text, text) to anon;

-- ---------------------------------------------------------------- study stats for everyone signed in (2026-12-10, Heramb)
-- The team's numbers, open to every signed-in tester instead of only /admin. Totals only: no names, emails, ids,
-- places, free text or per-person rows. Any group with fewer than 3 people is hidden (its people still count in the
-- totals), so nobody's own answers can be read off a small group. Test and QA data are left out.
create or replace function halftime._public_stats() returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  with ev as (select * from halftime.events where not test and coalesce(extra->>'qa', 'false') <> 'true'),
  s as (
    select extra->>'study' sid, visitor, max(extra->>'arm') arm,
      min(received_at) filter (where event = 'study_start') started,
      bool_or(event = 'study_end') ended,
      max(halftime._num(extra->'minutes')) filter (where event = 'study_end') + coalesce(sum(halftime._num(extra->'min')) filter (where event = 'study_reclass'), 0) minutes,
      max(halftime._num(extra->'break_min')) filter (where event = 'study_end') break_min,
      count(*) filter (where event = 'study_suggest') suggested,
      count(*) filter (where event = 'study_response' and value = 'take') taken,
      max(extra->>'finished') filter (where event = 'study_checkin') finished,
      max(extra->>'place') filter (where event = 'study_checkin') place,
      max(halftime._num(extra->'timing')) filter (where event = 'study_checkin') timing
    from ev where event like 'study\_%' and event <> 'study_sus' and extra ? 'study' group by 1, 2),
  ok as (select * from s where arm in ('halftime', 'pomodoro') and started is not null),
  arms as (
    select arm, count(distinct visitor) people, jsonb_build_object('arm', arm, 'people', count(distinct visitor), 'sessions', count(*), 'ended', count(*) filter (where ended),
      'avg_min', round(avg(minutes)::numeric, 1), 'median_min', round((percentile_cont(0.5) within group (order by minutes))::numeric, 1),
      'suggested', sum(suggested), 'taken', sum(taken),
      'checkins', count(finished), 'fin_yes', count(*) filter (where finished = 'yes'), 'fin_mostly', count(*) filter (where finished = 'mostly'), 'fin_no', count(*) filter (where finished = 'no'),
      'place_n', count(place), 'place_yes', count(*) filter (where place = 'yes'),
      'timing_n', count(timing), 'timing_soon', count(*) filter (where timing <= -0.2), 'timing_spot', count(*) filter (where timing > -0.2 and timing < 0.2), 'timing_late', count(*) filter (where timing >= 0.2)) a
    from ok group by arm),
  days as (
    select to_char(d, 'YYYY-MM-DD') as day, count(ok.sid) as sessions, coalesce(round(sum(ok.minutes)), 0) as minutes
    from generate_series((now() at time zone 'America/New_York')::date - 27, (now() at time zone 'America/New_York')::date, interval '1 day') d
    left join ok on (ok.started at time zone 'America/New_York')::date = d::date group by d),
  dev as (select coalesce(nullif(device, ''), 'unknown') device, count(distinct visitor) c from ev where event = 'page_view' group by 1),
  sus as (select halftime._num(to_jsonb(value)) score from ev where event = 'study_sus')
  select jsonb_build_object(
    'k', 3,
    'signed_up', (select count(distinct visitor) from ev where event = 'account_created'),
    'visitors', (select count(distinct visitor) from ev where event = 'page_view'),
    'people', (select count(distinct visitor) from ok),
    'sessions', (select count(*) from ok),
    'minutes', (select coalesce(round(sum(minutes)), 0) from ok),
    'breaks_taken', (select coalesce(sum(taken), 0) from ok),
    'arms', coalesce((select jsonb_agg(case when people >= 3 then a else jsonb_build_object('arm', arm, 'hidden', true) end order by arm) from arms), '[]'),
    'days', coalesce((select jsonb_agg(jsonb_build_array(day, sessions, minutes) order by day) from days), '[]'),
    'devices', coalesce((select jsonb_agg(jsonb_build_array(device, c) order by c desc) from dev where c >= 3), '[]'),
    'sus', (select case when count(score) >= 3 then jsonb_build_object('n', count(score), 'avg', round(avg(score)::numeric, 1)) end from sus),
    'since', (select min(received_at) from ev)
  ) $$;
create or replace function public.halftime_public_stats(p_key text) returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  select case when not halftime._server_ok(p_key) then jsonb_build_object('ok', false, 'error', 'key')
    else halftime._public_stats() || jsonb_build_object('ok', true) end $$;
revoke all on function halftime._public_stats() from public, anon, authenticated;
revoke all on function public.halftime_public_stats(text) from public, anon, authenticated;
grant execute on function public.halftime_public_stats(text) to anon;
-- ================================================================ 2026-12-08 · phone (Heramb: a read-only phone view, and the phone as the break notifier)
-- Nothing new is collected. (1) A signed-in person reads back their own session events, which their Mac already sent
-- because they agreed to share. (2) A phone's push address can carry the person's coded id, so the Mac's session can
-- queue the same fixed-template notifications for that person's phones. Both need the server key (HALFTIME_DB_KEY),
-- so the site's public key can't read anyone's sessions or make anyone's phone buzz.

-- (1) your own session events, last 35 days, from your Mac or a browser (test-speed and load-test rows left out)
create or replace function public.halftime_my_events(p_key text, p_person text) returns jsonb
language sql stable security definer set search_path = halftime, public, extensions as $$
  select case when not halftime._server_ok(p_key) then jsonb_build_object('ok', false, 'error', 'key')
    when p_person is null or p_person !~ '^p_[0-9a-f]{20}$' then jsonb_build_object('ok', false, 'error', 'person')
    else jsonb_build_object('ok', true, 'rows', coalesce((select jsonb_agg(jsonb_build_object('event', event, 'value', value, 'at', at, 'extra', extra) order by at) from (
      select e.event, e.value, coalesce(e.client_time, e.received_at) at, e.extra
      from halftime.events e
      where e.person = p_person and not e.test and coalesce(e.extra->>'qa', 'false') <> 'true'
        and e.event in ('study_start', 'study_end', 'study_checkin', 'study_feedback', 'study_extend')
        and e.received_at > now() - interval '35 days'
      order by e.received_at desc limit 3000) t), '[]')) end $$;

-- (2) push addresses that belong to a signed-in person, and notifications relayed from their Mac session
alter table halftime.push_subs add column if not exists person text;
alter table halftime.push_subs add column if not exists relay boolean not null default false;
create index if not exists push_subs_person on halftime.push_subs (person) where relay;
alter table halftime.push_jobs add column if not exists relay boolean not null default false;

-- the phone says "send my Mac's breaks here" (relay on) or stops it. Only an address that already exists.
create or replace function public.halftime_push_link(p_key text, p_visitor text, p_person text, p_relay boolean) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare n int;
begin
  if not halftime._server_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'key'); end if;
  if p_person is null or p_person !~ '^p_[0-9a-f]{20}$' then return jsonb_build_object('ok', false, 'error', 'person'); end if;
  update halftime.push_subs set person = case when p_relay then p_person else null end, relay = coalesce(p_relay, false), updated_at = now()
    where visitor = p_visitor;
  get diagnostics n = row_count;
  if not coalesce(p_relay, false) then update halftime.push_jobs set state = 'cancelled' where visitor = p_visitor and relay and state = 'pending'; end if;
  return jsonb_build_object('ok', true, 'linked', n > 0);
end $$;

-- p = { from, study, jobs: [{kind, at, m}], replace, cancel: [kinds] | null, test }. From the Mac (p.from = its own visitor
-- id, which never receives these): queue or cancel the session's notifications on each of the person's relay phones.
-- The same kinds, limits and 12-hour window as halftime_push_schedule.
create or replace function public.halftime_push_relay(p_key text, p_person text, p jsonb) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare st text := halftime._s(p->'study', 64); src text := halftime._s(p->'from', 64); v text; n int := 0; k int; phones int := 0;
begin
  if not halftime._server_ok(p_key) then return jsonb_build_object('ok', false, 'error', 'key'); end if;
  if p_person is null or p_person !~ '^p_[0-9a-f]{20}$' or st is null then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  for v in select s.visitor from halftime.push_subs s where s.person = p_person and s.relay and s.visitor <> coalesce(src, '') loop
    phones := phones + 1;
    if jsonb_typeof(p->'cancel') = 'array' or p ? 'cancel' then
      update halftime.push_jobs set state = 'cancelled' where visitor = v and relay and study = st and state = 'pending'
        and (jsonb_typeof(p->'cancel') <> 'array' or kind in (select jsonb_array_elements_text(p->'cancel')));
      continue;
    end if;
    if jsonb_typeof(p->'jobs') <> 'array' then continue; end if;
    if coalesce((p->>'replace')::boolean, true) then update halftime.push_jobs set state = 'cancelled' where visitor = v and relay and study = st and state = 'pending'; end if;
    if (select count(*) from halftime.push_jobs where visitor = v and state = 'pending') + least(jsonb_array_length(p->'jobs'), 24) > 30
       or (select count(*) from halftime.push_jobs where visitor = v and created_at > now() - interval '1 day') > 400 then continue; end if;
    insert into halftime.push_jobs (visitor, study, kind, m, fire_at, test, relay)
    select v, st, halftime._s(j->'kind', 24), coalesce(halftime._num(j->'m')::int, 0), halftime._ts(halftime._s(j->'at', 40)), coalesce((p->>'test')::boolean, false), true
    from jsonb_array_elements(p->'jobs') with ordinality as r(j, i)
    where i <= 24 and halftime._s(j->'kind', 24) in ('suggest_walk', 'suggest_break', 'suggest_keep', 'break_over', 'pomo_break', 'pomo_work')
      and halftime._ts(halftime._s(j->'at', 40)) between now() - interval '1 minute' and now() + interval '12 hours';
    get diagnostics k = row_count; n := n + k;
  end loop;
  return jsonb_build_object('ok', true, 'phones', phones, 'scheduled', n);
end $$;

-- the sender needs to know a job was relayed (its words say the reasons are on the Mac)
create or replace function public.halftime_push_take(p_id bigint, p_token text) returns jsonb
language sql security definer set search_path = halftime, public, extensions as $$
  select coalesce((select jsonb_build_object('ok', true, 'kind', j.kind, 'm', j.m, 'study', j.study, 'relay', j.relay, 'endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth)
    from halftime.push_jobs j join halftime.push_subs s on s.visitor = j.visitor
    where j.id = p_id and j.token = p_token and j.state = 'claimed'), jsonb_build_object('ok', false)) $$;

-- "Delete my data" also unlinks every phone of that person (their addresses and anything queued for them)
create or replace function public.halftime_forget(p_visitor text, p_person text default null) returns jsonb
language plpgsql security definer set search_path = halftime, public, extensions as $$
declare n int; np int := 0;
begin
  if p_visitor is null or length(p_visitor) < 16 then return jsonb_build_object('ok', false, 'error', 'bad'); end if;
  if p_person is not null and p_person !~ '^p_[0-9a-f]{20}$' then p_person := null; end if;
  delete from halftime.push_jobs where visitor = p_visitor or (p_person is not null and visitor in (select visitor from halftime.push_subs where person = p_person));
  delete from halftime.push_subs where visitor = p_visitor or (p_person is not null and person = p_person);
  delete from halftime.events where visitor = p_visitor or (p_person is not null and person = p_person);
  get diagnostics n = row_count;
  if p_person is not null then
    delete from halftime.profiles where person = p_person; get diagnostics np = row_count;
    delete from halftime.chat where person = p_person;
    delete from halftime.members where person = p_person;
  end if;
  delete from halftime.issues where kind = 'report' and people <@ array_remove(array[p_visitor, p_person], null);
  update halftime.issues set people = array_remove(array_remove(people, p_visitor), p_person)
    where people && array_remove(array[p_visitor, p_person], null);
  if n + np > 0 then insert into halftime.events (visitor, event, value) values ('deleted', 'data_deleted', (n + np)::text); end if;
  return jsonb_build_object('ok', true, 'deleted', n, 'profile', np > 0);
end $$;

revoke all on function public.halftime_my_events(text, text), public.halftime_push_link(text, text, text, boolean), public.halftime_push_relay(text, text, jsonb),
  public.halftime_push_take(bigint, text), public.halftime_forget(text, text) from public, anon, authenticated;
grant execute on function public.halftime_my_events(text, text), public.halftime_push_link(text, text, text, boolean), public.halftime_push_relay(text, text, jsonb),
  public.halftime_push_take(bigint, text), public.halftime_forget(text, text) to anon;
