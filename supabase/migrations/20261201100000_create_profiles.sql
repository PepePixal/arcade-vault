-- Public profile per auth user. The username is the unique public name that
-- also becomes scores.player_name. Rows are created only by handle_new_user().
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
    check (username ~ '^[A-Z0-9 -]{3,12}$' and username = btrim(username)),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using (auth.uid() = id);

-- Default privileges are revoked for public tables, so grant explicitly.
-- No insert, update or delete for clients.
grant select on public.profiles to authenticated;

-- True when the name is free in profiles and was never used by a guest score.
create or replace function public.is_username_available(p_username text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_username is not null
    and not exists (
      select 1 from public.profiles where username = p_username
    )
    and not exists (
      select 1 from public.scores
      where player_name = p_username and user_id is null
    );
$$;

revoke execute on function public.is_username_available(text) from public;
grant execute on function public.is_username_available(text) to anon, authenticated;

-- Creates the profile on signup. Raising an exception here aborts the signUp,
-- so auth.users never holds an account without a valid, free username.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text := new.raw_user_meta_data ->> 'username';
begin
  if v_username is null
    or v_username !~ '^[A-Z0-9 -]{3,12}$'
    or v_username <> btrim(v_username) then
    raise exception 'invalid_username' using errcode = 'check_violation';
  end if;

  if not public.is_username_available(v_username) then
    raise exception 'username_taken' using errcode = 'unique_violation';
  end if;

  insert into public.profiles (id, username)
  values (new.id, v_username);

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();
