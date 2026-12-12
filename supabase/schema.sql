-- ════════════════════════════════════════════════════════════════════════════
--  Nibi — Supabase schema
--
--  Paste the whole file into Supabase → SQL Editor → New query → Run.
--  It is idempotent: running it again changes nothing and loses no data.
--
--  ┌──────────────────────────────────────────────────────────────────────────┐
--  │  DEMO ONLY — READ THIS                                                   │
--  │                                                                          │
--  │  There is no real authentication in the hackathon build. Every table     │
--  │  below gets a row-level-security policy that lets the public `anon` key  │
--  │  read AND write EVERYTHING. Anyone who has the project URL and the anon  │
--  │  key (both are bundled in the app) can read every profile, every chat    │
--  │  message and every location, and can impersonate any user.               │
--  │                                                                          │
--  │  Before real users: add Supabase Auth, replace every "nibi demo …"       │
--  │  policy with per-user policies, and move ticket claiming, friendship     │
--  │  changes and token signing behind the server (see                        │
--  │  supabase/functions/livekit-token).                                      │
--  └──────────────────────────────────────────────────────────────────────────┘
--
--  Column naming mirrors shared/contracts.ts (camelCase there, snake_case here);
--  the mapping lives in app/src/lib/backend/cloud/rows.ts.
-- ════════════════════════════════════════════════════════════════════════════


-- ───────────────────────────── identity ─────────────────────────────

create table if not exists public.profiles (
  id          text primary key,                      -- UserId, e.g. NIBI-7K3F
  name        text not null,
  photo       text not null default '',              -- small JPEG data URL, '' = initials
  hue         smallint not null default 0,           -- 0–359
  ticket_code text not null,
  phone_hash  text,                                  -- sha256(E.164) hex, opt-in
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()     -- bumped on every edit; clients cache photos by it
);

alter table public.profiles add column if not exists updated_at timestamptz not null default now();

create index if not exists profiles_phone_hash_idx
  on public.profiles (phone_hash) where phone_hash is not null;
create index if not exists profiles_ticket_code_idx
  on public.profiles (ticket_code);

create table if not exists public.tickets (
  code       text primary key,                       -- e.g. BP26-GA-8F3K2M
  tier       text not null check (tier in ('GA', 'VIP', 'BACKSTAGE')),
  festival   text not null,
  label      text not null,
  valid_from date not null,
  valid_to   date not null,
  gate_id    text,
  owner_id   text references public.profiles (id) on delete set null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists tickets_owner_idx
  on public.tickets (owner_id) where owner_id is not null;


-- ────────────────────────────── friends ─────────────────────────────

-- One row per pair, stored with a < b (byte order, same as a JavaScript sort).
create table if not exists public.friendships (
  a            text not null references public.profiles (id) on delete cascade,
  b            text not null references public.profiles (id) on delete cascade,
  status       text not null default 'pending' check (status in ('pending', 'accepted')),
  via          text not null default 'id' check (via in ('qr', 'id', 'contacts')),
  requested_by text not null references public.profiles (id) on delete cascade,
  created_at   timestamptz not null default now(),
  accepted_at  timestamptz,
  primary key (a, b),
  constraint friendships_ordered check (a collate "C" < b collate "C"),
  constraint friendships_requester check (requested_by = a or requested_by = b)
);

create index if not exists friendships_b_idx on public.friendships (b);

-- Realtime DELETE events carry the whole old row, so a client can tell it was theirs.
alter table public.friendships replica identity full;


-- ─────────────────────────────── chat ───────────────────────────────

create table if not exists public.conversations (
  id         text primary key,                       -- dm-<idA>_<idB> or g-<uuid>
  kind       text not null check (kind in ('dm', 'group')),
  name       text not null default '',
  created_by text references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.conversation_members (
  conv_id   text not null references public.conversations (id) on delete cascade,
  user_id   text not null references public.profiles (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conv_id, user_id)
);

create index if not exists conversation_members_user_idx
  on public.conversation_members (user_id);

create table if not exists public.messages (
  id        uuid primary key,                        -- generated by the client: a retry is a no-op
  conv_id   text not null references public.conversations (id) on delete cascade,
  sender_id text not null references public.profiles (id) on delete cascade,
  body      jsonb not null,                          -- MessageBody from shared/contracts.ts
  sent_at   timestamptz not null default now()       -- server clock orders the conversation
);

create index if not exists messages_conv_sent_idx
  on public.messages (conv_id, sent_at desc);


-- ───────────────────────────── location ─────────────────────────────

-- Durable last-known position. Live positions travel over MQTT (16-byte
-- packets); this row is refreshed at most once a minute as a fallback for
-- when the broker has lost its retained message.
create table if not exists public.locations (
  user_id    text primary key references public.profiles (id) on delete cascade,
  lat        double precision not null,
  lng        double precision not null,
  acc        real not null default 0,
  heading    real,
  ts         bigint not null,                        -- unix ms, from the phone's GPS fix
  background boolean not null default false,
  battery    smallint,
  updated_at timestamptz not null default now()
);


-- ─────────────────────────────── RPCs ───────────────────────────────

-- Allocates a unique user id and claims the ticket in one transaction.
-- Raises 'ticket_invalid' (unknown code) or 'ticket_used' (already claimed).
create or replace function public.nibi_create_profile(
  p_name        text,
  p_photo       text,
  p_ticket_code text,
  p_phone_hash  text default null
)
returns public.profiles
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Must match USER_ID_ALPHABET in shared/contracts.ts (no 0/O/1/I/L).
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_code     text := upper(btrim(p_ticket_code));
  v_name     text := left(btrim(coalesce(p_name, '')), 60);
  v_owner    text;
  v_id       text;
  v_profile  public.profiles;
  v_tries    integer := 0;
begin
  if v_name = '' then
    raise exception 'name_required';
  end if;

  -- The row lock makes two phones scanning the same ticket queue up here.
  select t.owner_id into v_owner from public.tickets t where t.code = v_code for update;
  if not found then
    raise exception 'ticket_invalid';
  end if;
  if v_owner is not null then
    raise exception 'ticket_used';
  end if;

  loop
    v_tries := v_tries + 1;
    if v_tries > 200 then
      raise exception 'id_space_exhausted';
    end if;

    select 'NIBI-' || string_agg(
             substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1), '')
      into v_id
      from generate_series(1, 4);

    -- NIBI-BT.. is reserved for the app's simulated demo crowd.
    if v_id like 'NIBI-BT%' then
      continue;
    end if;

    begin
      insert into public.profiles (id, name, photo, hue, ticket_code, phone_hash)
      values (v_id, v_name, coalesce(p_photo, ''), ((hashtext(v_id)::bigint & 2147483647) % 360)::smallint, v_code,
              nullif(btrim(coalesce(p_phone_hash, '')), ''))
      returning * into v_profile;
      exit;
    exception when unique_violation then
      null; -- id already taken: draw again
    end;
  end loop;

  update public.tickets set owner_id = v_id, claimed_at = now() where code = v_code;
  return v_profile;
end;
$$;

-- Contact matching in one POST (hash lists do not fit in a URL).
-- Returns public fields only: no ticket code, no phone hash.
-- (Dropped first because Postgres cannot change a function's return columns in place.)
drop function if exists public.nibi_match_contacts(text[]);
create or replace function public.nibi_match_contacts(p_hashes text[])
returns table (id text, name text, photo text, hue smallint, created_at timestamptz)
language sql
stable
set search_path = public
as $$
  select p.id, p.name, p.photo, p.hue, p.created_at
    from public.profiles p
   where p.phone_hash = any (p_hashes)
   limit 500;
$$;

-- My friend list without the photos (those are fetched only when `rev` changed).
drop function if exists public.nibi_friends(text);
create or replace function public.nibi_friends(p_user text)
returns table (
  other_id     text,
  status       text,
  via          text,
  requested_by text,
  since        timestamptz,
  name         text,
  hue          smallint,
  created_at   timestamptz,
  rev          timestamptz
)
language sql
stable
set search_path = public
as $$
  select p.id, f.status, f.via, f.requested_by, coalesce(f.accepted_at, f.created_at),
         p.name, p.hue, p.created_at, p.updated_at
    from public.friendships f
    join public.profiles p
      on p.id = case when f.a = p_user then f.b else f.a end
   where f.a = p_user or f.b = p_user;
$$;

-- Creates a conversation and its members; safe to call twice.
create or replace function public.nibi_create_conversation(
  p_id      text,
  p_kind    text,
  p_name    text,
  p_creator text,
  p_members text[]
)
returns void
language plpgsql
set search_path = public
as $$
begin
  insert into public.conversations (id, kind, name, created_by)
  values (p_id, p_kind, coalesce(p_name, ''), p_creator)
  on conflict (id) do nothing;

  insert into public.conversation_members (conv_id, user_id)
  select p_id, m.user_id from unnest(p_members) as m (user_id)
  on conflict do nothing;
end;
$$;

-- My conversations with their members and newest message, in one request.
drop function if exists public.nibi_conversations(text, text);
create or replace function public.nibi_conversations(p_user text, p_conv text default null)
returns table (
  id           text,
  kind         text,
  name         text,
  created_at   timestamptz,
  member_ids   text[],
  last_message jsonb
)
language sql
stable
set search_path = public
as $$
  select c.id, c.kind, c.name, c.created_at,
         (select array_agg(m.user_id order by m.user_id)
            from public.conversation_members m
           where m.conv_id = c.id),
         (select to_jsonb(x)
            from (select msg.id, msg.conv_id, msg.sender_id, msg.body, msg.sent_at
                    from public.messages msg
                   where msg.conv_id = c.id
                   order by msg.sent_at desc
                   limit 1) x)
    from public.conversations c
   where (p_conv is null or c.id = p_conv)
     and exists (select 1
                   from public.conversation_members me
                  where me.conv_id = c.id and me.user_id = p_user);
$$;


-- ───────────────────────────── realtime ─────────────────────────────

do $$
declare
  t text;
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    foreach t in array array['messages', 'friendships', 'conversation_members'] loop
      if not exists (
        select 1 from pg_publication_tables
         where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
      ) then
        execute format('alter publication supabase_realtime add table public.%I', t);
      end if;
    end loop;
  end if;
end;
$$;


-- ───────────────── access: DEMO ONLY, EVERYTHING IS OPEN ─────────────
--
--  !!  The policies below give the public anon key full read/write access.
--  !!  They exist so the hackathon build works without a login screen.
--  !!  Do not ship this to real users.

grant usage on schema public to anon, authenticated;

do $$
declare
  t text;
begin
  foreach t in array array[
    'profiles', 'tickets', 'friendships', 'conversations',
    'conversation_members', 'messages', 'locations'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('grant select, insert, update, delete on public.%I to anon, authenticated', t);
    execute format('drop policy if exists "nibi demo open access" on public.%I', t);
    execute format(
      'create policy "nibi demo open access" on public.%I for all to anon, authenticated using (true) with check (true)',
      t);
  end loop;
end;
$$;

grant execute on function public.nibi_create_profile(text, text, text, text) to anon, authenticated;
grant execute on function public.nibi_match_contacts(text[]) to anon, authenticated;
grant execute on function public.nibi_friends(text) to anon, authenticated;
grant execute on function public.nibi_create_conversation(text, text, text, text, text[]) to anon, authenticated;
grant execute on function public.nibi_conversations(text, text) to anon, authenticated;


-- ───────────────────────────── storage ──────────────────────────────

-- Public bucket for chat photos and voice notes: anyone with the URL can read.
insert into storage.buckets (id, name, public, file_size_limit)
values ('media', 'media', true, 10485760)
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit;

-- DEMO ONLY: the anon key may upload to and overwrite anything in the bucket.
drop policy if exists "nibi demo media read" on storage.objects;
create policy "nibi demo media read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'media');

drop policy if exists "nibi demo media insert" on storage.objects;
create policy "nibi demo media insert" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'media');

drop policy if exists "nibi demo media update" on storage.objects;
create policy "nibi demo media update" on storage.objects
  for update to anon, authenticated using (bucket_id = 'media') with check (bucket_id = 'media');


-- Tell PostgREST about the new tables and functions straight away.
notify pgrst, 'reload schema';
