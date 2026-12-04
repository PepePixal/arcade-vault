-- SPEC 19. OAuth signups (Google, GitHub) carry no username, so the profile is
-- created later by create_profile(). validate_new_username() becomes the single
-- source of the username rule, shared by the signup trigger, create_profile()
-- and is_username_available().

-- Raises if the name is malformed or already taken (by a profile or by a
-- historical guest score). Internal helper: no client may call it.
create or replace function public.validate_new_username(p_username text)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if p_username is null
    or p_username !~ '^[A-Z0-9 -]{3,12}$'
    or p_username <> btrim(p_username) then
    raise exception 'invalid_username' using errcode = 'check_violation';
  end if;

  if exists (select 1 from public.profiles where username = p_username)
    or exists (
      select 1 from public.scores
      where player_name = p_username and user_id is null
    ) then
    raise exception 'username_taken' using errcode = 'unique_violation';
  end if;
end;
$$;

revoke execute on function public.validate_new_username(text) from public, anon, authenticated;

-- True exactly when validate_new_username() would accept the name.
create or replace function public.is_username_available(p_username text)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.validate_new_username(p_username);
  return true;
exception
  when check_violation or unique_violation then
    return false;
end;
$$;

revoke execute on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;

-- Email signups (SPEC 18) send the username in the metadata: validate it and
-- create the profile, aborting the signUp if it is invalid or taken.
-- OAuth signups send none: create no profile, create_profile() will.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := new.raw_user_meta_data ->> 'username';
begin
  if v_username is null then
    return new;
  end if;

  perform public.validate_new_username(v_username);

  insert into public.profiles (id, username)
  values (new.id, v_username);

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Creates the profile of the signed-in user, once. Used by OAuth accounts
-- from /auth/elegir-nombre.
create or replace function public.create_profile(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'not_authenticated' using errcode = 'insufficient_privilege';
  end if;

  if exists (select 1 from public.profiles where id = v_user_id) then
    raise exception 'profile_exists' using errcode = 'unique_violation';
  end if;

  perform public.validate_new_username(p_username);

  insert into public.profiles (id, username)
  values (v_user_id, p_username);
exception
  -- A concurrent insert won the race between the checks and the insert.
  when unique_violation then
    if exists (select 1 from public.profiles where id = v_user_id) then
      raise exception 'profile_exists' using errcode = 'unique_violation';
    end if;
    raise exception 'username_taken' using errcode = 'unique_violation';
end;
$$;

revoke execute on function public.create_profile(text) from public, anon;
grant execute on function public.create_profile(text) to authenticated;
