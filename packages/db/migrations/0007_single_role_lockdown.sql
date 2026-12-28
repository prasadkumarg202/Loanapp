-- Single-role hosts (e.g. AapStack) may expose the project schema through
-- their own REST/GraphQL gateway using other roles (anon, authenticated…).
-- LoanApp's row-level security depends on request context that only the app
-- sets, so on such hosts no other role may touch these objects directly.
-- On standard hosts this migration does nothing.
do $$
declare
  r record;
  s text := current_schema();
begin
  if coalesce(current_setting('loanapp.single_role', true), '') <> 'on' then
    return;
  end if;

  execute format('revoke all on all tables in schema %I from public', s);
  execute format('revoke all on all sequences in schema %I from public', s);
  execute format('revoke all on all functions in schema %I from public', s);

  for r in
    select distinct grantee from information_schema.role_table_grants
    where table_schema = s and grantee not in (current_user, 'PUBLIC')
  loop
    execute format('revoke all on all tables in schema %I from %I', s, r.grantee);
    execute format('revoke all on all sequences in schema %I from %I', s, r.grantee);
    execute format('revoke all on all functions in schema %I from %I', s, r.grantee);
  end loop;

  -- Stop future tables and functions from being granted automatically, where the host allows it.
  for r in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role', 'authenticator') loop
    begin
      execute format('alter default privileges in schema %I revoke all on tables from %I', s, r.rolname);
      execute format('alter default privileges in schema %I revoke all on sequences from %I', s, r.rolname);
      execute format('alter default privileges in schema %I revoke all on functions from %I', s, r.rolname);
    exception when insufficient_privilege then
      raise notice 'could not change default privileges for %', r.rolname;
    end;
  end loop;
end $$;
