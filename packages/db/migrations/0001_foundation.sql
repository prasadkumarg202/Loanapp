-- Foundation: extensions, private schema for helpers, request-context functions.
--
-- Security model
-- --------------
-- The web app connects as a NON-owner role (APP_DB_ROLE, default loanapp_app).
-- Row-level security is therefore enforced on every query it makes.
-- Each request runs inside a transaction that sets:
--   app.user_id   – the authenticated user (uuid) or empty
--   app.system    – 'on' only for trusted server jobs (OTP, webhooks, notifications)
--   app.status_source – who is changing an application status (customer|platform|staff|lender)
-- These are set with set_config(..., true) so they vanish at transaction end.
-- On Supabase, app.current_user_id() can be redefined to return auth.uid().

create extension if not exists pgcrypto;
create extension if not exists citext;

create schema if not exists app;

create or replace function app.current_user_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create or replace function app.is_system() returns boolean
language sql stable as $$
  select coalesce(current_setting('app.system', true), '') = 'on'
$$;

create or replace function app.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- Staff roles. Customers have no row here.
create table user_roles_catalog (
  role text primary key,
  description text not null
);
insert into user_roles_catalog (role, description) values
  ('super_admin',          'Full access including role management'),
  ('operations_manager',   'Runs operations: all applications, assignments, reports'),
  ('loan_officer',         'Works assigned applications end to end'),
  ('document_reviewer',    'Reviews and verifies uploaded documents'),
  ('partner_manager',      'Maintains lender partners, products and published rates'),
  ('support_agent',        'Handles support tickets; no document access by default'),
  ('auditor',              'Read-only access to records and audit history');

create sequence application_ref_seq start 100001;
