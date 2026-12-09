-- Manage admins from the website instead of SQL.
--   * The first signed-in person to click "Become the first admin" on /admin.html
--     becomes admin, but only while NO admin exists. After that the button is gone.
--   * Admins can then add/remove other admins by username from the Admins tab.
-- Additive only.

create or replace function public.cc_has_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.cc_admins);
$$;

create or replace function public.cc_claim_first_admin() returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  perform pg_advisory_xact_lock(7373001);            -- two simultaneous clicks cannot both win
  if exists (select 1 from public.cc_admins) then
    raise exception 'An admin already exists. Ask them to add you from the Admins tab.';
  end if;
  insert into public.cc_admins (user_id) values (auth.uid());
end $$;

create or replace function public.cc_list_admins()
returns table (user_id uuid, username text, display_name text, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  return query
    select a.user_id, p.username, p.display_name, a.created_at
      from public.cc_admins a left join public.cc_artist_profiles p on p.id = a.user_id
     order by a.created_at;
end $$;

create or replace function public.cc_add_admin(p_username text) returns void
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  select id into v_id from public.cc_artist_profiles where username = lower(trim(p_username));
  if not found then
    raise exception 'No artist profile with that username. They must sign up and create a profile first.';
  end if;
  insert into public.cc_admins (user_id) values (v_id) on conflict do nothing;
end $$;

create or replace function public.cc_remove_admin(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cc_is_admin() then raise exception 'Admin access required.'; end if;
  if (select count(*) from public.cc_admins) <= 1 then
    raise exception 'You cannot remove the last admin.';
  end if;
  delete from public.cc_admins where user_id = p_user;
end $$;

revoke all on function public.cc_has_admin(), public.cc_claim_first_admin(), public.cc_list_admins(),
  public.cc_add_admin(text), public.cc_remove_admin(uuid) from public;
grant execute on function public.cc_has_admin(), public.cc_claim_first_admin() to authenticated;
grant execute on function public.cc_list_admins(), public.cc_add_admin(text), public.cc_remove_admin(uuid) to authenticated;

-- Supabase grants EXECUTE on new functions to `anon` by default. Every function below
-- already refuses callers who are not signed in (or not admin), but remove the grant anyway.
revoke execute on function public.cc_has_admin(), public.cc_claim_first_admin(), public.cc_list_admins(),
  public.cc_add_admin(text), public.cc_remove_admin(uuid),
  public.cc_submit_artwork(uuid), public.cc_moderate_artwork(uuid, text, text), public.cc_cast_vote(uuid, uuid),
  public.cc_sync_competitions(), public.cc_tally(uuid), public.cc_publish_result(uuid, uuid), public.cc_admin_stats()
  from anon;

-- make the API see the new functions right away
notify pgrst, 'reload schema';
