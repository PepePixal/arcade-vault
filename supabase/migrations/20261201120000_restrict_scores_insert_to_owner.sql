-- SPEC 18 step 9. Only signed-in players insert scores, and only as themselves.
-- Must run after the client that sends user_id (step 8) is deployed, or every
-- save fails. Reads stay public.
drop policy "scores_insert_public" on public.scores;

revoke insert on public.scores from anon;

-- (select auth.uid()) is evaluated once per statement instead of per row.
create policy "scores_insert_own"
  on public.scores
  for insert
  to authenticated
  with check (user_id = (select auth.uid()));
