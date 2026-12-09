-- Community features: comments, likes, chat rooms, member moderation, content reports.
-- Additive only. All writes are limited by RLS + triggers (rate limits, mute/ban checks);
-- admin actions go through SECURITY DEFINER functions.
-- Safety by design: no private/direct messages (the platform welcomes artists of any age);
-- chat is in moderated public rooms, signed-in members only.

-- ------------------------------------------------------- member status ----
create table public.cc_member_status (
  user_id uuid primary key references auth.users (id) on delete cascade,
  banned boolean not null default false,
  muted_until timestamptz,
  reason text,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
alter table public.cc_member_status enable row level security;
create policy cc_member_status_own on public.cc_member_status for select to authenticated
  using (user_id = auth.uid());          -- so the UI can say "you are muted until …"

create or replace function public.cc_can_post() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and not exists (
    select 1 from public.cc_member_status s
     where s.user_id = auth.uid() and (s.banned or s.muted_until > now()));
$$;

-- --------------------------------------------------------------- comments ----
create table public.cc_comments (
  id uuid primary key default gen_random_uuid(),
  artwork_id uuid not null references public.cc_artworks (id) on delete cascade,
  author_id uuid not null references public.cc_artist_profiles (id) on delete cascade,
  parent_id uuid references public.cc_comments (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  status text not null default 'visible' check (status in ('visible','hidden')),
  hidden_reason text,
  created_at timestamptz not null default now()
);
create index cc_comments_artwork_idx on public.cc_comments (artwork_id, created_at);
create index cc_comments_author_idx on public.cc_comments (author_id, created_at desc);

create function public.cc_guard_comment() returns trigger language plpgsql as $$
declare p public.cc_comments;
begin
  new.status := 'visible'; new.hidden_reason := null; new.created_at := now();
  if new.parent_id is not null then
    select * into p from public.cc_comments where id = new.parent_id;
    if not found or p.artwork_id <> new.artwork_id then raise exception 'Invalid reply target.'; end if;
    if p.parent_id is not null then raise exception 'Replies can only go one level deep.'; end if;
  end if;
  if exists (select 1 from public.cc_comments where author_id = new.author_id and created_at > now() - interval '4 seconds') then
    raise exception 'Slow down a little before posting again.';
  end if;
  if (select count(*) from public.cc_comments where author_id = new.author_id and created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Comment limit reached for this hour. Please try again later.';
  end if;
  return new;
end $$;
create trigger cc_comments_guard before insert on public.cc_comments
  for each row execute function public.cc_guard_comment();

alter table public.cc_comments enable row level security;
create policy cc_comments_public on public.cc_comments for select using (
  status = 'visible' and exists (select 1 from public.cc_artworks a where a.id = artwork_id and a.status = 'approved'));
create policy cc_comments_own on public.cc_comments for select to authenticated using (author_id = auth.uid());
create policy cc_comments_admin on public.cc_comments for select to authenticated using (public.cc_is_admin());
create policy cc_comments_insert on public.cc_comments for insert to authenticated with check (
  author_id = auth.uid() and public.cc_can_post()
  and exists (select 1 from public.cc_artworks a where a.id = artwork_id and a.status = 'approved'));
create policy cc_comments_delete on public.cc_comments for delete to authenticated
  using (author_id = auth.uid() or public.cc_is_admin());

-- ------------------------------------------------------------------ likes ----
create table public.cc_likes (
  artwork_id uuid not null references public.cc_artworks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (artwork_id, user_id)
);
alter table public.cc_likes enable row level security;
create policy cc_likes_own on public.cc_likes for select to authenticated using (user_id = auth.uid());
create policy cc_likes_insert on public.cc_likes for insert to authenticated with check (
  user_id = auth.uid() and public.cc_can_post()
  and exists (select 1 from public.cc_artworks a where a.id = artwork_id and a.status = 'approved'));
create policy cc_likes_delete on public.cc_likes for delete to authenticated using (user_id = auth.uid());

-- Public counts only (who liked stays private). Runs with the owner's rights on purpose.
create view public.cc_artwork_stats as
  select a.id as artwork_id,
         (select count(*) from public.cc_likes l where l.artwork_id = a.id) as likes,
         (select count(*) from public.cc_comments c where c.artwork_id = a.id and c.status = 'visible') as comments
    from public.cc_artworks a where a.status = 'approved';
grant select on public.cc_artwork_stats to anon, authenticated;

-- ------------------------------------------------------------------- chat ----
create table public.cc_chat_rooms (
  slug text primary key check (slug ~ '^[a-z0-9-]{2,30}$'),
  title text not null,
  description text,
  admin_only boolean not null default false,
  position int not null default 0
);
alter table public.cc_chat_rooms enable row level security;
create policy cc_rooms_read on public.cc_chat_rooms for select using (true);
create policy cc_rooms_admin on public.cc_chat_rooms for all to authenticated
  using (public.cc_is_admin()) with check (public.cc_is_admin());
insert into public.cc_chat_rooms (slug, title, description, admin_only, position) values
  ('lounge', 'Community Lounge', 'Say hi, share what you are working on, meet other artists.', false, 1),
  ('feedback', 'Feedback Corner', 'Ask for kind, useful feedback on works in progress.', false, 2),
  ('announcements', 'Announcements', 'News from the SSAS team (read-only).', true, 3)
on conflict (slug) do nothing;

create table public.cc_chat_messages (
  id bigint generated always as identity primary key,
  room text not null references public.cc_chat_rooms (slug) on delete cascade,
  author_id uuid not null references public.cc_artist_profiles (id) on delete cascade,
  body text not null check (char_length(btrim(body)) between 1 and 500),
  deleted boolean not null default false,
  deleted_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index cc_chat_room_idx on public.cc_chat_messages (room, id desc);
create index cc_chat_author_idx on public.cc_chat_messages (author_id, created_at desc);

create function public.cc_guard_message() returns trigger language plpgsql as $$
declare r public.cc_chat_rooms;
begin
  new.deleted := false; new.deleted_by := null; new.created_at := now();
  select * into r from public.cc_chat_rooms where slug = new.room;
  if r.admin_only and not public.cc_is_admin() then raise exception 'Only the SSAS team can post in this room.'; end if;
  if exists (select 1 from public.cc_chat_messages where author_id = new.author_id and created_at > now() - interval '1500 milliseconds') then
    raise exception 'Slow down a little before sending again.';
  end if;
  if (select count(*) from public.cc_chat_messages where author_id = new.author_id and created_at > now() - interval '1 minute') >= 20 then
    raise exception 'You are sending messages very fast. Please wait a moment.';
  end if;
  return new;
end $$;
create trigger cc_chat_guard before insert on public.cc_chat_messages
  for each row execute function public.cc_guard_message();

alter table public.cc_chat_messages enable row level security;
-- Chat is for signed-in members only (read and write).
create policy cc_chat_read on public.cc_chat_messages for select to authenticated
  using (not deleted or public.cc_is_admin());
create policy cc_chat_insert on public.cc_chat_messages for insert to authenticated
  with check (author_id = auth.uid() and public.cc_can_post());

do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.cc_chat_messages;
  end if;
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------- reports ----
create table public.cc_content_reports (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('comment','message')),
  target_id text not null check (char_length(target_id) <= 64),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reason text not null check (char_length(btrim(reason)) between 3 and 500),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index cc_content_reports_one_open on public.cc_content_reports (kind, target_id, reporter_id) where status = 'open';
create index cc_content_reports_status_idx on public.cc_content_reports (status, created_at desc);

create function public.cc_guard_content_report() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'open'; new.resolved_by := null; new.resolved_at := null;
  else
    new.kind := old.kind; new.target_id := old.target_id; new.reporter_id := old.reporter_id; new.reason := old.reason;
    if new.status <> old.status then new.resolved_by := auth.uid(); new.resolved_at := now(); end if;
  end if;
  return new;
end $$;
create trigger cc_content_reports_guard before insert or update on public.cc_content_reports
  for each row execute function public.cc_guard_content_report();

alter table public.cc_content_reports enable row level security;
create policy cc_cr_insert on public.cc_content_reports for insert to authenticated
  with check (reporter_id = auth.uid() and public.cc_can_post());
create policy cc_cr_read on public.cc_content_reports for select to authenticated
  using (reporter_id = auth.uid() or public.cc_is_admin());
create policy cc_cr_update on public.cc_content_reports for update to authenticated
  using (public.cc_is_admin()) with check (public.cc_is_admin());

-- -------------------------------------------------------------- functions ----
create or replace function public.cc_moderate_comment(p_id uuid, p_action text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  if p_action = 'hide' then
    update public.cc_comments set status = 'hidden', hidden_reason = nullif(btrim(p_reason), '') where id = p_id;
  elsif p_action = 'unhide' then
    update public.cc_comments set status = 'visible', hidden_reason = null where id = p_id;
  elsif p_action = 'delete' then
    delete from public.cc_comments where id = p_id;
  else
    raise exception 'Unknown action "%".', p_action;
  end if;
  if not found then raise exception 'Comment not found.'; end if;
end $$;

create or replace function public.cc_delete_message(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m public.cc_chat_messages;
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  select * into m from public.cc_chat_messages where id = p_id;
  if not found then raise exception 'Message not found.'; end if;
  if m.author_id <> auth.uid() and not public.cc_is_admin() then raise exception 'You can only delete your own messages.'; end if;
  update public.cc_chat_messages set deleted = true, deleted_by = auth.uid() where id = p_id;
end $$;

create or replace function public.cc_set_member_status(p_username text, p_action text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  select id into v_id from public.cc_artist_profiles where username = lower(btrim(p_username));
  if not found then raise exception 'No member with that username.'; end if;
  if exists (select 1 from public.cc_admins where user_id = v_id) then raise exception 'Admins cannot be muted or banned.'; end if;
  insert into public.cc_member_status (user_id) values (v_id) on conflict do nothing;
  update public.cc_member_status set
      banned = (p_action = 'ban'),
      muted_until = case p_action when 'mute_1h' then now() + interval '1 hour' when 'mute_24h' then now() + interval '24 hours'
                                  when 'mute_7d' then now() + interval '7 days' else null end,
      reason = case when p_action = 'clear' then null else nullif(btrim(p_reason), '') end,
      updated_by = auth.uid(), updated_at = now()
    where user_id = v_id;
  if p_action not in ('mute_1h','mute_24h','mute_7d','ban','clear') then raise exception 'Unknown action "%".', p_action; end if;
end $$;

create or replace function public.cc_list_member_status()
returns table (user_id uuid, username text, display_name text, banned boolean, muted_until timestamptz, reason text, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  return query
    select s.user_id, p.username, p.display_name, s.banned, s.muted_until, s.reason, s.updated_at
      from public.cc_member_status s left join public.cc_artist_profiles p on p.id = s.user_id
     where s.banned or s.muted_until > now() order by s.updated_at desc;
end $$;

revoke all on function public.cc_can_post(), public.cc_moderate_comment(uuid, text, text), public.cc_delete_message(bigint),
  public.cc_set_member_status(text, text, text), public.cc_list_member_status() from public;
revoke execute on function public.cc_moderate_comment(uuid, text, text), public.cc_delete_message(bigint),
  public.cc_set_member_status(text, text, text), public.cc_list_member_status() from anon;
grant execute on function public.cc_can_post(), public.cc_moderate_comment(uuid, text, text), public.cc_delete_message(bigint),
  public.cc_set_member_status(text, text, text), public.cc_list_member_status() to authenticated;
-- RLS policies call cc_can_post() for the signed-in role, so anon never needs it.

notify pgrst, 'reload schema';
