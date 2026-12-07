-- SPEC 20: rls_auto_enable() is the function behind Supabase's `ensure_rls`
-- event trigger (enables RLS on new tables). No client needs to call it
-- through /rest/v1/rpc, so revoke EXECUTE from the API roles. The event
-- trigger keeps working: it is fired by the database, not by these roles.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
