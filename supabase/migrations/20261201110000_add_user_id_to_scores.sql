-- SPEC 18 step 7. scores.user_id already exists (nullable, references
-- auth.users on delete set null) since 20261119103524_create_scores.sql, so
-- this migration only adds its index and the trigger that ties player_name to
-- the account. Existing rows are not modified: their user_id stays null.
create index scores_user_id_idx on public.scores (user_id);

-- For account scores, the stored name is always the profile username, whatever
-- the client sent. Guest rows (user_id null) keep their player_name.
create or replace function public.set_score_player_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
begin
  if new.user_id is null then
    return new;
  end if;

  select username into v_username
  from public.profiles
  where id = new.user_id;

  if v_username is null then
    raise exception 'profile_not_found' using errcode = 'foreign_key_violation';
  end if;

  new.player_name := v_username;
  return new;
end;
$$;

revoke execute on function public.set_score_player_name() from public, anon, authenticated;

create trigger scores_set_player_name
  before insert on public.scores
  for each row
  execute function public.set_score_player_name();
