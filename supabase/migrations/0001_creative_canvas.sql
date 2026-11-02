-- SSAS Creative Canvas — community art gallery, weekly competitions, voting.
-- Additive only: creates cc_* tables, functions, policies and two storage buckets.
-- Does not touch existing tables, users or data.
--
-- Security model
--   * Every table has RLS enabled. Clients never write moderation state, votes or
--     results directly; they call the SECURITY DEFINER functions at the bottom.
--   * Admins are rows in public.cc_admins (managed in SQL only, see README).
--   * Voting rules (auth, one vote, open window, eligible artwork) are enforced in
--     cc_cast_vote() and by a UNIQUE constraint, never by the client.

-- ---------------------------------------------------------------- admins ----
create table public.cc_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.cc_admins enable row level security;  -- no policies: invisible to clients

create function public.cc_is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cc_admins where user_id = auth.uid());
$$;

create function public.cc_touch_updated_at() returns trigger language plpgsql as $$
begin new.updated_at := now(); return new; end $$;

create function public.cc_valid_links(p_links text[]) returns boolean
language sql immutable as $$
  select not exists (
    select 1 from unnest(p_links) u where u !~* '^https?://[^[:space:]]{4,200}$'
  );
$$;

-- -------------------------------------------------------------- profiles ----
create table public.cc_artist_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (char_length(display_name) between 2 and 60),
  avatar_path text check (char_length(avatar_path) <= 200),
  bio text check (char_length(bio) <= 500),
  interests text[] not null default '{}' check (cardinality(interests) <= 8),
  city text check (char_length(city) <= 60),
  links text[] not null default '{}' check (cardinality(links) <= 4 and public.cc_valid_links(links)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger cc_profiles_touch before update on public.cc_artist_profiles
  for each row execute function public.cc_touch_updated_at();
alter table public.cc_artist_profiles enable row level security;
-- Profile rows hold only public fields (email/phone stay in auth.users).
create policy cc_profiles_read on public.cc_artist_profiles for select using (true);
create policy cc_profiles_insert on public.cc_artist_profiles for insert to authenticated
  with check (id = auth.uid());
create policy cc_profiles_update on public.cc_artist_profiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- -------------------------------------------------------------- artworks ----
create table public.cc_artworks (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.cc_artist_profiles (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 120),
  image_path text not null unique,
  description text not null check (char_length(description) between 10 and 2000),
  medium text not null check (medium in ('painting','drawing','digital art','mixed media',
    'photography','printmaking','sculpture','illustration','other')),
  year_created int not null check (year_created between 1900 and 2100),
  dimensions text check (char_length(dimensions) <= 60),
  category text check (char_length(category) <= 40),
  status text not null default 'draft' check (status in
    ('draft','pending','approved','rejected','changes_requested','unpublished')),
  declared_original boolean not null default false,
  accepted_guidelines boolean not null default false,
  consent_display boolean not null default false,
  review_note text,
  submitted_at timestamptz,
  approved_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cc_image_in_owner_folder check (image_path like artist_id::text || '/%'),
  constraint cc_consents_before_review check
    (status = 'draft' or (declared_original and accepted_guidelines and consent_display))
);
create index cc_artworks_status_idx on public.cc_artworks (status, approved_at desc);
create index cc_artworks_artist_idx on public.cc_artworks (artist_id);

-- Moderation columns can only change through the definer functions below, which
-- set the transaction-local flag cc.bypass.
create function public.cc_guard_artwork() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('cc.bypass', true), '') = 'on' then
    new.updated_at := now();
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'draft';
    new.review_note := null; new.submitted_at := null; new.approved_at := null;
    new.reviewed_at := null; new.reviewed_by := null;
    return new;
  end if;
  if old.status not in ('draft','changes_requested','rejected') then
    raise exception 'This artwork can no longer be edited (status: %).', old.status;
  end if;
  new.artist_id := old.artist_id;
  new.status := old.status;
  new.review_note := old.review_note; new.submitted_at := old.submitted_at;
  new.approved_at := old.approved_at; new.reviewed_at := old.reviewed_at;
  new.reviewed_by := old.reviewed_by;
  new.updated_at := now();
  return new;
end $$;
create trigger cc_artworks_guard before insert or update on public.cc_artworks
  for each row execute function public.cc_guard_artwork();

alter table public.cc_artworks enable row level security;
create policy cc_artworks_public on public.cc_artworks for select using (status = 'approved');
create policy cc_artworks_own_read on public.cc_artworks for select to authenticated
  using (artist_id = auth.uid());
create policy cc_artworks_admin_read on public.cc_artworks for select to authenticated
  using (public.cc_is_admin());
create policy cc_artworks_insert on public.cc_artworks for insert to authenticated
  with check (artist_id = auth.uid());
create policy cc_artworks_update on public.cc_artworks for update to authenticated
  using (artist_id = auth.uid() and status in ('draft','changes_requested','rejected'))
  with check (artist_id = auth.uid());
create policy cc_artworks_delete on public.cc_artworks for delete to authenticated
  using (artist_id = auth.uid() and status in ('draft','changes_requested','rejected'));

create table public.cc_artwork_moderation_logs (
  id bigint generated always as identity primary key,
  artwork_id uuid not null references public.cc_artworks (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete set null,
  action text not null check (action in
    ('submit','resubmit','approve','reject','request_changes','unpublish','republish')),
  from_status text not null,
  to_status text not null,
  note text,
  created_at timestamptz not null default now()
);
create index cc_logs_artwork_idx on public.cc_artwork_moderation_logs (artwork_id, created_at);
alter table public.cc_artwork_moderation_logs enable row level security;
create policy cc_logs_admin on public.cc_artwork_moderation_logs for select to authenticated
  using (public.cc_is_admin());
create policy cc_logs_owner on public.cc_artwork_moderation_logs for select to authenticated
  using (exists (select 1 from public.cc_artworks a
                 where a.id = artwork_id and a.artist_id = auth.uid()));

-- ---------------------------------------------------------- competitions ----
create function public.cc_effective_status(p_status text, p_start timestamptz, p_end timestamptz)
returns text language sql stable as $$
  select case
    when p_status = 'scheduled' and now() >= p_end then 'voting_closed'
    when p_status = 'scheduled' and now() >= p_start then 'voting_open'
    when p_status = 'voting_open' and now() >= p_end then 'voting_closed'
    else p_status
  end;
$$;

create table public.cc_competitions (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 3 and 120),
  description text check (char_length(description) <= 1000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status text not null default 'draft' check (status in
    ('draft','scheduled','voting_open','voting_closed','results_published')),
  -- earliest_entry: ties go to the artwork added to the competition first.
  -- admin_choice: the admin picks among tied artworks when publishing; if none is
  --   picked the earliest_entry rule is used as the documented fallback.
  tie_break text not null default 'earliest_entry' check (tie_break in ('earliest_entry','admin_choice')),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint cc_window check (ends_at > starts_at)
);
create trigger cc_competitions_touch before update on public.cc_competitions
  for each row execute function public.cc_touch_updated_at();

create view public.cc_competitions_v with (security_invoker = true) as
  select c.*, public.cc_effective_status(c.status, c.starts_at, c.ends_at) as effective_status
  from public.cc_competitions c;

create table public.cc_competition_entries (
  competition_id uuid not null references public.cc_competitions (id) on delete cascade,
  artwork_id uuid not null references public.cc_artworks (id) on delete cascade,
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (competition_id, artwork_id)
);
create index cc_entries_artwork_idx on public.cc_competition_entries (artwork_id);

create table public.cc_competition_votes (
  id bigint generated always as identity primary key,
  competition_id uuid not null,
  artwork_id uuid not null,
  voter_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint cc_one_vote_per_competition unique (competition_id, voter_id),
  constraint cc_vote_for_entry foreign key (competition_id, artwork_id)
    references public.cc_competition_entries (competition_id, artwork_id) on delete cascade
);
create index cc_votes_tally_idx on public.cc_competition_votes (competition_id, artwork_id);

create table public.cc_competition_results (
  competition_id uuid primary key references public.cc_competitions (id) on delete cascade,
  winning_artwork_id uuid not null references public.cc_artworks (id),
  vote_count int not null,
  total_votes int not null,
  tie_broken boolean not null default false,
  tie_note text,
  published_by uuid references auth.users (id) on delete set null,
  published_at timestamptz not null default now()
);
create index cc_results_winner_idx on public.cc_competition_results (winning_artwork_id);

create function public.cc_guard_competition() returns trigger language plpgsql as $$
begin
  if coalesce(current_setting('cc.bypass', true), '') = 'on' then return new; end if;
  if tg_op = 'UPDATE' and old.status = 'results_published' then
    raise exception 'A published competition is final and cannot be edited.';
  end if;
  if new.status = 'results_published' then
    raise exception 'Results are published only through cc_publish_result().';
  end if;
  return new;
end $$;
create trigger cc_competitions_guard before insert or update on public.cc_competitions
  for each row execute function public.cc_guard_competition();

create function public.cc_guard_entry() returns trigger language plpgsql as $$
declare c public.cc_competitions; a public.cc_artworks;
begin
  select * into c from public.cc_competitions where id = new.competition_id;
  if public.cc_effective_status(c.status, c.starts_at, c.ends_at) not in ('draft','scheduled') then
    raise exception 'Entries are locked once voting has started.';
  end if;
  select * into a from public.cc_artworks where id = new.artwork_id;
  if a.status <> 'approved' then raise exception 'Only approved artworks are eligible.'; end if;
  if exists (select 1 from public.cc_competition_results where winning_artwork_id = new.artwork_id) then
    raise exception 'This artwork already won a previous competition.';
  end if;
  return new;
end $$;
create trigger cc_entries_guard before insert on public.cc_competition_entries
  for each row execute function public.cc_guard_entry();

alter table public.cc_competitions enable row level security;
create policy cc_comp_public on public.cc_competitions for select using (status <> 'draft');
create policy cc_comp_admin_read on public.cc_competitions for select to authenticated
  using (public.cc_is_admin());
create policy cc_comp_admin_insert on public.cc_competitions for insert to authenticated
  with check (public.cc_is_admin());
create policy cc_comp_admin_update on public.cc_competitions for update to authenticated
  using (public.cc_is_admin()) with check (public.cc_is_admin());
create policy cc_comp_admin_delete on public.cc_competitions for delete to authenticated
  using (public.cc_is_admin() and status = 'draft');

alter table public.cc_competition_entries enable row level security;
create policy cc_entries_public on public.cc_competition_entries for select using (
  exists (select 1 from public.cc_competitions c where c.id = competition_id and c.status <> 'draft'));
create policy cc_entries_admin_read on public.cc_competition_entries for select to authenticated
  using (public.cc_is_admin());
create policy cc_entries_admin_insert on public.cc_competition_entries for insert to authenticated
  with check (public.cc_is_admin() and added_by = auth.uid());
create policy cc_entries_admin_delete on public.cc_competition_entries for delete to authenticated
  using (public.cc_is_admin() and exists (select 1 from public.cc_competitions c
    where c.id = competition_id
      and public.cc_effective_status(c.status, c.starts_at, c.ends_at) in ('draft','scheduled')));

alter table public.cc_competition_votes enable row level security;
-- Voters can read only their own vote; nobody can write directly; totals are not exposed.
create policy cc_votes_own on public.cc_competition_votes for select to authenticated
  using (voter_id = auth.uid());

alter table public.cc_competition_results enable row level security;
create policy cc_results_public on public.cc_competition_results for select using (
  exists (select 1 from public.cc_competitions c
          where c.id = competition_id and c.status = 'results_published'));
create policy cc_results_admin on public.cc_competition_results for select to authenticated
  using (public.cc_is_admin());

-- --------------------------------------------------------------- reports ----
create table public.cc_reports (
  id uuid primary key default gen_random_uuid(),
  artwork_id uuid not null references public.cc_artworks (id) on delete cascade,
  reporter_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('copyright','removal_request','inappropriate','other')),
  details text not null check (char_length(details) between 10 and 1500),
  status text not null default 'open' check (status in ('open','resolved','dismissed')),
  admin_note text,
  resolved_by uuid references auth.users (id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index cc_reports_one_open on public.cc_reports (artwork_id, reporter_id, kind)
  where status = 'open';
create index cc_reports_status_idx on public.cc_reports (status, created_at desc);

create function public.cc_guard_report() returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.status := 'open'; new.admin_note := null; new.resolved_by := null; new.resolved_at := null;
  else
    new.artwork_id := old.artwork_id; new.reporter_id := old.reporter_id;
    new.kind := old.kind; new.details := old.details;
    if new.status <> old.status then new.resolved_by := auth.uid(); new.resolved_at := now(); end if;
  end if;
  return new;
end $$;
create trigger cc_reports_guard before insert or update on public.cc_reports
  for each row execute function public.cc_guard_report();

alter table public.cc_reports enable row level security;
create policy cc_reports_insert on public.cc_reports for insert to authenticated
  with check (reporter_id = auth.uid()
    and exists (select 1 from public.cc_artworks a where a.id = artwork_id
                and (a.status = 'approved' or a.artist_id = auth.uid())));
create policy cc_reports_read on public.cc_reports for select to authenticated
  using (reporter_id = auth.uid() or public.cc_is_admin());
create policy cc_reports_admin_update on public.cc_reports for update to authenticated
  using (public.cc_is_admin()) with check (public.cc_is_admin());

-- ------------------------------------------------------------- functions ----
create function public.cc_submit_artwork(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a public.cc_artworks; v_action text;
begin
  if auth.uid() is null then raise exception 'Please sign in.'; end if;
  select * into a from public.cc_artworks where id = p_id and artist_id = auth.uid() for update;
  if not found then raise exception 'Artwork not found.'; end if;
  if a.status not in ('draft','changes_requested','rejected') then
    raise exception 'This artwork cannot be submitted from status "%".', a.status;
  end if;
  if not (a.declared_original and a.accepted_guidelines and a.consent_display) then
    raise exception 'All declarations must be accepted before submitting.';
  end if;
  v_action := case when a.status = 'draft' then 'submit' else 'resubmit' end;
  perform set_config('cc.bypass', 'on', true);
  update public.cc_artworks
     set status = 'pending', submitted_at = now(), review_note = null
   where id = p_id;
  perform set_config('cc.bypass', 'off', true);
  insert into public.cc_artwork_moderation_logs (artwork_id, actor_id, action, from_status, to_status)
  values (p_id, auth.uid(), v_action, a.status, 'pending');
end $$;

create function public.cc_moderate_artwork(p_id uuid, p_action text, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare a public.cc_artworks; v_to text; v_from_ok text[]; v_log text;
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  select * into a from public.cc_artworks where id = p_id for update;
  if not found then raise exception 'Artwork not found.'; end if;
  case p_action
    when 'approve' then v_to := 'approved'; v_from_ok := array['pending'];
    when 'republish' then v_to := 'approved'; v_from_ok := array['unpublished'];
    when 'reject' then v_to := 'rejected'; v_from_ok := array['pending'];
    when 'request_changes' then v_to := 'changes_requested'; v_from_ok := array['pending'];
    when 'unpublish' then v_to := 'unpublished'; v_from_ok := array['approved'];
    else raise exception 'Unknown action "%".', p_action;
  end case;
  v_log := p_action;
  if not (a.status = any (v_from_ok)) then
    raise exception 'Cannot % an artwork that is "%".', p_action, a.status;
  end if;
  if p_action in ('reject','request_changes','unpublish') and char_length(coalesce(trim(p_note), '')) < 5 then
    raise exception 'A reason of at least 5 characters is required.';
  end if;
  perform set_config('cc.bypass', 'on', true);
  update public.cc_artworks
     set status = v_to, review_note = nullif(trim(p_note), ''), reviewed_at = now(),
         reviewed_by = auth.uid(),
         approved_at = case when v_to = 'approved' then coalesce(approved_at, now()) else approved_at end
   where id = p_id;
  perform set_config('cc.bypass', 'off', true);
  insert into public.cc_artwork_moderation_logs (artwork_id, actor_id, action, from_status, to_status, note)
  values (p_id, auth.uid(), v_log, a.status, v_to, nullif(trim(p_note), ''));
end $$;

create function public.cc_cast_vote(p_competition uuid, p_artwork uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.cc_competitions; v_owner uuid; v_confirmed timestamptz;
begin
  if auth.uid() is null then raise exception 'Please sign in to vote.'; end if;
  select email_confirmed_at into v_confirmed from auth.users where id = auth.uid();
  if v_confirmed is null then raise exception 'Please verify your email address before voting.'; end if;
  select * into c from public.cc_competitions where id = p_competition;
  if not found or public.cc_effective_status(c.status, c.starts_at, c.ends_at) <> 'voting_open' then
    raise exception 'Voting is not open for this competition.';
  end if;
  select a.artist_id into v_owner
    from public.cc_competition_entries e join public.cc_artworks a on a.id = e.artwork_id
   where e.competition_id = p_competition and e.artwork_id = p_artwork and a.status = 'approved';
  if not found then raise exception 'This artwork is not eligible in this competition.'; end if;
  if v_owner = auth.uid() then raise exception 'You cannot vote for your own artwork.'; end if;
  insert into public.cc_competition_votes (competition_id, artwork_id, voter_id)
  values (p_competition, p_artwork, auth.uid())
  on conflict (competition_id, voter_id) do nothing;
  if not found then raise exception 'You have already voted in this competition.'; end if;
end $$;

-- Persist time-driven transitions (display already uses effective_status).
create function public.cc_sync_competitions() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  perform set_config('cc.bypass', 'on', true);
  update public.cc_competitions
     set status = public.cc_effective_status(status, starts_at, ends_at)
   where status in ('scheduled','voting_open')
     and public.cc_effective_status(status, starts_at, ends_at) <> status;
  perform set_config('cc.bypass', 'off', true);
end $$;

-- Vote totals: admins only, and only after voting has closed (fairness).
create function public.cc_tally(p_competition uuid)
returns table (artwork_id uuid, votes bigint, entered_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare c public.cc_competitions;
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  select * into c from public.cc_competitions where id = p_competition;
  if not found then raise exception 'Competition not found.'; end if;
  if public.cc_effective_status(c.status, c.starts_at, c.ends_at) not in ('voting_closed','results_published') then
    raise exception 'Totals stay hidden until voting closes.';
  end if;
  return query
    select e.artwork_id, count(v.id), e.created_at
      from public.cc_competition_entries e
      join public.cc_artworks a on a.id = e.artwork_id and a.status = 'approved'
      left join public.cc_competition_votes v
        on v.competition_id = e.competition_id and v.artwork_id = e.artwork_id
     where e.competition_id = p_competition
     group by e.artwork_id, e.created_at
     order by 2 desc, e.created_at asc, e.artwork_id asc;
end $$;

create function public.cc_publish_result(p_competition uuid, p_artwork uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare c public.cc_competitions; v_top bigint; v_total bigint; v_tied uuid[]; v_win uuid;
        v_broken boolean := false; v_note text;
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  select * into c from public.cc_competitions where id = p_competition for update;
  if not found then raise exception 'Competition not found.'; end if;
  if c.status = 'results_published' then raise exception 'Results are already published.'; end if;
  if public.cc_effective_status(c.status, c.starts_at, c.ends_at) <> 'voting_closed' then
    raise exception 'Voting must be closed before publishing results.';
  end if;
  select coalesce(sum(votes), 0), coalesce(max(votes), 0) into v_total, v_top from public.cc_tally(p_competition);
  if v_total = 0 then raise exception 'No votes were cast; there is no winner to publish.'; end if;
  select array_agg(artwork_id order by entered_at, artwork_id) into v_tied
    from public.cc_tally(p_competition) where votes = v_top;
  if p_artwork is not null and not (p_artwork = any (v_tied)) then
    raise exception 'The chosen artwork is not among the top-voted artworks.';
  end if;
  if cardinality(v_tied) = 1 then
    v_win := v_tied[1];
  else
    v_broken := true;
    if c.tie_break = 'admin_choice' and p_artwork is not null then
      v_win := p_artwork; v_note := 'Tie resolved by admin choice.';
    else
      v_win := v_tied[1]; v_note := 'Tie resolved by earliest entry' ||
        case when c.tie_break = 'admin_choice' then ' (fallback: admin made no choice).' else '.' end;
    end if;
  end if;
  insert into public.cc_competition_results
    (competition_id, winning_artwork_id, vote_count, total_votes, tie_broken, tie_note, published_by)
  values (p_competition, v_win, v_top, v_total, v_broken, v_note, auth.uid());
  perform set_config('cc.bypass', 'on', true);
  update public.cc_competitions set status = 'results_published' where id = p_competition;
  perform set_config('cc.bypass', 'off', true);
end $$;

create function public.cc_admin_stats() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  return jsonb_build_object(
    'pending', (select count(*) from public.cc_artworks where status = 'pending'),
    'approved', (select count(*) from public.cc_artworks where status = 'approved'),
    'open_reports', (select count(*) from public.cc_reports where status = 'open'),
    'active_competition', (select id from public.cc_competitions_v
        where effective_status = 'voting_open' order by ends_at limit 1),
    'total_votes', (select count(*) from public.cc_competition_votes v
        join public.cc_competition_entries e
          on e.competition_id = v.competition_id and e.artwork_id = v.artwork_id),
    'featured_artists', (select count(distinct a.artist_id)
        from public.cc_competition_results r join public.cc_artworks a on a.id = r.winning_artwork_id)
  );
end $$;

revoke all on function public.cc_submit_artwork(uuid), public.cc_moderate_artwork(uuid, text, text),
  public.cc_cast_vote(uuid, uuid), public.cc_sync_competitions(), public.cc_tally(uuid),
  public.cc_publish_result(uuid, uuid), public.cc_admin_stats() from public;
grant execute on function public.cc_is_admin() to anon, authenticated;
grant execute on function public.cc_submit_artwork(uuid), public.cc_moderate_artwork(uuid, text, text),
  public.cc_cast_vote(uuid, uuid), public.cc_sync_competitions(), public.cc_tally(uuid),
  public.cc_publish_result(uuid, uuid), public.cc_admin_stats() to authenticated;

grant select on public.cc_competitions_v to anon, authenticated;

-- --------------------------------------------------------------- storage ----
-- Artwork originals live in a PRIVATE bucket; the policies below let the owner,
-- admins, and (for approved works only) everyone read via signed URLs.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types) values
  ('cc-artworks', 'cc-artworks', false, 5242880, array['image/jpeg','image/png','image/webp']),
  ('cc-avatars',  'cc-avatars',  true,  1048576, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;

create policy cc_artworks_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'cc-artworks' and (storage.foldername(name))[1] = auth.uid()::text);
create policy cc_artworks_read on storage.objects for select using (
  bucket_id = 'cc-artworks' and (
    (auth.uid() is not null and (storage.foldername(name))[1] = auth.uid()::text)
    or public.cc_is_admin()
    or exists (select 1 from public.cc_artworks a where a.image_path = name and a.status = 'approved')));
create policy cc_artworks_remove on storage.objects for delete to authenticated
  using (bucket_id = 'cc-artworks' and (storage.foldername(name))[1] = auth.uid()::text
    and not exists (select 1 from public.cc_artworks a where a.image_path = name
                    and a.status not in ('draft','changes_requested','rejected')));
create policy cc_avatars_read on storage.objects for select using (bucket_id = 'cc-avatars');
create policy cc_avatars_write on storage.objects for insert to authenticated
  with check (bucket_id = 'cc-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy cc_avatars_replace on storage.objects for update to authenticated
  using (bucket_id = 'cc-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy cc_avatars_remove on storage.objects for delete to authenticated
  using (bucket_id = 'cc-avatars' and (storage.foldername(name))[1] = auth.uid()::text);
