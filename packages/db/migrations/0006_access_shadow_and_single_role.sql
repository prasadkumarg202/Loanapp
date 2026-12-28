-- Access lookups that RLS helper functions read instead of the protected
-- tables themselves, so security does not depend on the helpers bypassing RLS.
--
-- Why: on hosts that give us a single database role (e.g. AapStack), that role
-- owns the tables, so RLS must be FORCED on the owner. A forced policy on
-- `applications` that calls owns_application(), which reads `applications`,
-- would recurse. Reading these trigger-maintained tables avoids that, and
-- behaves identically on hosts with a separate app role.
--
-- These tables have no RLS and are never queried by the app directly.

create table access_app_owner (
  application_id uuid primary key references applications(id) on delete cascade,
  user_id uuid not null
);
create table access_assignment (
  application_id uuid primary key references applications(id) on delete cascade,
  assignee_user_id uuid not null
);
create table access_staff_role (
  user_id uuid not null,
  role text not null,
  primary key (user_id, role)
);
create index on access_app_owner (user_id);
create index on access_assignment (assignee_user_id);

insert into access_app_owner select id, user_id from applications;
insert into access_assignment select application_id, assignee_user_id from application_assignments where active;
insert into access_staff_role select user_id, role from user_roles on conflict do nothing;

------------------------------------------------------------------ maintenance triggers
create or replace function app.sync_access_app_owner() returns trigger
language plpgsql security definer set search_path = {{DATA_SCHEMA}}, pg_temp as $$
begin
  if tg_op = 'DELETE' then
    delete from access_app_owner where application_id = old.id;
    return old;
  end if;
  insert into access_app_owner (application_id, user_id) values (new.id, new.user_id)
  on conflict (application_id) do update set user_id = excluded.user_id;
  return new;
end $$;
create trigger applications_access_sync after insert or update of user_id or delete on applications
  for each row execute function app.sync_access_app_owner();

create or replace function app.sync_access_assignment() returns trigger
language plpgsql security definer set search_path = {{DATA_SCHEMA}}, pg_temp as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    delete from access_assignment where application_id = old.application_id and assignee_user_id = old.assignee_user_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.active then
    insert into access_assignment (application_id, assignee_user_id) values (new.application_id, new.assignee_user_id)
    on conflict (application_id) do update set assignee_user_id = excluded.assignee_user_id;
  end if;
  return coalesce(new, old);
end $$;
create trigger assignments_access_sync after insert or update or delete on application_assignments
  for each row execute function app.sync_access_assignment();

create or replace function app.sync_access_staff_role() returns trigger
language plpgsql security definer set search_path = {{DATA_SCHEMA}}, pg_temp as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    delete from access_staff_role where user_id = old.user_id and role = old.role;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    insert into access_staff_role (user_id, role) values (new.user_id, new.role) on conflict do nothing;
  end if;
  return coalesce(new, old);
end $$;
create trigger user_roles_access_sync after insert or update or delete on user_roles
  for each row execute function app.sync_access_staff_role();

------------------------------------------------------------------ helpers read the lookups
create or replace function app.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = {{DATA_SCHEMA}}, pg_temp as $$
  select exists (select 1 from access_staff_role r where r.user_id = app.current_user_id() and r.role = any(roles))
$$;

create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = {{DATA_SCHEMA}}, pg_temp as $$
  select exists (select 1 from access_staff_role where user_id = app.current_user_id())
$$;

create or replace function app.owns_application(p_app uuid) returns boolean
language sql stable security definer set search_path = {{DATA_SCHEMA}}, pg_temp as $$
  select exists (select 1 from access_app_owner o where o.application_id = p_app and o.user_id = app.current_user_id())
$$;

create or replace function app.is_assigned(p_app uuid) returns boolean
language sql stable security definer set search_path = {{DATA_SCHEMA}}, pg_temp as $$
  select exists (select 1 from access_assignment x where x.application_id = p_app and x.assignee_user_id = app.current_user_id())
$$;

create or replace function app.is_unassigned(p_app uuid) returns boolean
language sql stable security definer set search_path = {{DATA_SCHEMA}}, pg_temp as $$
  select not exists (select 1 from access_assignment x where x.application_id = p_app)
$$;

------------------------------------------------------------------ catalogue: allow trusted server jobs
drop policy partners_write on lender_partners;
create policy partners_write on lender_partners for all
  using (app.is_system() or app.has_role('super_admin','partner_manager'))
  with check (app.is_system() or app.has_role('super_admin','partner_manager'));
drop policy products_write on lender_products;
create policy products_write on lender_products for all
  using (app.is_system() or app.has_role('super_admin','partner_manager'))
  with check (app.is_system() or app.has_role('super_admin','partner_manager'));
drop policy rates_insert on rate_history;
create policy rates_insert on rate_history for insert
  with check (app.is_system() or app.has_role('super_admin','partner_manager'));
drop policy elig_write on product_eligibility_rules;
create policy elig_write on product_eligibility_rules for all
  using (app.is_system() or app.has_role('super_admin','partner_manager'))
  with check (app.is_system() or app.has_role('super_admin','partner_manager'));

------------------------------------------------------------------ single-role hosts: RLS applies to the owner too
-- The migration runner sets loanapp.single_role = 'on' when DB_MODE=single-role.
do $$
declare t text;
begin
  if coalesce(current_setting('loanapp.single_role', true), '') = 'on' then
    for t in
      select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = current_schema() and c.relkind = 'r' and c.relrowsecurity
    loop
      execute format('alter table %I force row level security', t);
    end loop;
  end if;
end $$;
