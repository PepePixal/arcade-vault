-- Fixes the auth_rls_initplan performance advisor on profiles_select_own
-- (created in 20261201100000_create_profiles.sql). Same rule, but
-- (select auth.uid()) is evaluated once per statement instead of per row.
drop policy "profiles_select_own" on public.profiles;

create policy "profiles_select_own"
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = id);
