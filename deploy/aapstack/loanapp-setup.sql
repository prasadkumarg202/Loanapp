-- LoanApp database setup for schema "project_loanapp" (single-role host).
-- Generated 2026-12-28T10:48:47.897Z. Safe to run once on an empty schema; re-running fails on existing objects.
begin;
set local search_path = project_loanapp, public;
set local loanapp.single_role = 'on';
create table if not exists schema_migrations (filename text primary key, checksum text not null, applied_at timestamptz not null default now());

-- ===== 0001_foundation.sql =====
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
-- On Supabase, project_loanapp.current_user_id() can be redefined to return auth.uid().



create or replace function project_loanapp.current_user_id() returns uuid
language sql stable as $$
  select nullif(current_setting('app.user_id', true), '')::uuid
$$;

create or replace function project_loanapp.is_system() returns boolean
language sql stable as $$
  select coalesce(current_setting('app.system', true), '') = 'on'
$$;

create or replace function project_loanapp.set_updated_at() returns trigger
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

insert into schema_migrations (filename, checksum) values ('0001_foundation.sql', '1bbba7e8586199f3a343ad9a465d3324659f5a6126d5f3f9e04bf1312553a58d');

-- ===== 0002_tables.sql =====
-- Core tables. UUID keys, FK constraints, timestamps, explicit ownership.

------------------------------------------------------------------ identity
create table profiles (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+91[6-9][0-9]{9}$'),
  full_name text,
  email text,
  preferred_language text not null default 'en' check (preferred_language in ('en','hi','te')),
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  role text not null references user_roles_catalog(role),
  granted_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  unique (user_id, role)
);

-- OTP challenges: only a salted hash of the code is stored.
create table auth_otp_challenges (
  id uuid primary key default gen_random_uuid(),
  phone text not null,
  code_hash text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  ip_hash text,
  created_at timestamptz not null default now()
);
create index on auth_otp_challenges (phone, created_at desc);

-- Sessions: the cookie holds a random token; only its SHA-256 is stored.
create table auth_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  revoked_at timestamptz,
  user_agent text,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index on auth_sessions (user_id);

create table user_consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  application_id uuid,
  consent_type text not null,
  consent_version text not null,
  text_sha256 text not null,
  granted boolean not null,
  granted_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  user_agent text,
  ip_hash text
);
create index on user_consents (user_id, consent_type);

create table data_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  kind text not null check (kind in ('account_deletion','data_export','correction')),
  status text not null default 'open' check (status in ('open','in_progress','completed','rejected')),
  note text,
  resolved_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

------------------------------------------------------------------ lenders
create table lender_partners (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  lender_type text not null check (lender_type in ('bank','housing_finance_company','nbfc','sandbox')),
  website text,
  -- Whether we have a signed agreement permitting us to show and route to this lender.
  authorization_status text not null default 'not_authorized'
    check (authorization_status in ('not_authorized','in_discussion','authorized','sandbox')),
  integration_status text not null default 'none' check (integration_status in ('none','sandbox','live','suspended')),
  adapter_key text,
  display_allowed boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table lender_products (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid not null references lender_partners(id) on delete restrict,
  name text not null,
  purposes text[] not null,
  applicant_types text[] not null,
  min_amount numeric(14,2) not null check (min_amount > 0),
  max_amount numeric(14,2) not null,
  min_tenure_months int not null,
  max_tenure_months int not null,
  rate_type text not null check (rate_type in ('floating','fixed','hybrid')),
  processing_fee_percent numeric(6,3) not null default 0,
  processing_fee_min numeric(12,2) not null default 0,
  processing_fee_max numeric(12,2),
  other_flat_fees numeric(12,2) not null default 0,
  prepayment_note text not null default '',
  eligibility_summary text not null default '',
  required_documents text[] not null default '{}',
  data_status text not null default 'illustrative' check (data_status in ('illustrative','unverified','verified')),
  is_published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (max_amount >= min_amount),
  check (max_tenure_months >= min_tenure_months)
);
create index on lender_products (partner_id);

-- Every published rate carries its source and verification date.
create table rate_history (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references lender_products(id) on delete cascade,
  rate_min_percent numeric(6,3) not null check (rate_min_percent > 0),
  rate_max_percent numeric(6,3) not null,
  effective_from date not null,
  source_url text,
  verified_on date,
  verified_by uuid references profiles(id),
  note text,
  created_at timestamptz not null default now(),
  check (rate_max_percent >= rate_min_percent)
);
create index on rate_history (product_id, effective_from desc, created_at desc);

create table product_eligibility_rules (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references lender_products(id) on delete cascade, -- null = platform default
  version text not null,
  rules jsonb not null,
  enabled boolean not null default false,
  source_url text,
  verified_on date,
  created_at timestamptz not null default now()
);

------------------------------------------------------------------ applications
create table applications (
  id uuid primary key default gen_random_uuid(),
  reference_no text not null unique
    default ('LA' || to_char(now() at time zone 'Asia/Kolkata', 'YYMM') || '-' || nextval('application_ref_seq')),
  user_id uuid not null references profiles(id) on delete restrict,
  loan_purpose text not null check (loan_purpose in
    ('purchase','construction','plot_construction','renovation','balance_transfer','top_up','loan_against_property')),
  status text not null default 'draft' check (status in (
    'draft','submitted','documents_pending','documents_received','verification_in_progress',
    'submitted_to_lender','lender_review','additional_info_requested',
    'approved','declined','withdrawal_requested','withdrawn','disbursed')),
  requested_amount numeric(14,2) check (requested_amount > 0),
  tenure_months int check (tenure_months between 12 and 480),
  preferred_partner_id uuid references lender_partners(id),
  preferred_product_id uuid references lender_products(id),
  has_co_applicant boolean not null default false,
  current_step int not null default 2,
  submit_idempotency_key text unique,
  submitted_at timestamptz,
  withdrawn_at timestamptz,
  retention_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on applications (user_id, status);
create index on applications (status, created_at desc);
-- At most one open draft per customer per loan purpose (resume instead of duplicate).
create unique index applications_one_draft_per_purpose on applications (user_id, loan_purpose) where status = 'draft';

alter table user_consents add constraint user_consents_application_fk
  foreign key (application_id) references applications(id) on delete set null;

create table applicants (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references applications(id) on delete cascade,
  full_name text not null,
  date_of_birth date not null,
  email text,
  phone text not null,
  residential_status text not null check (residential_status in ('resident','nri')),
  city text not null,
  state text not null,
  pincode text check (pincode ~ '^[1-9][0-9]{5}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table co_applicants (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  full_name text not null,
  relationship text not null,
  date_of_birth date not null,
  employment_type text not null,
  monthly_net_income numeric(12,2) not null default 0 check (monthly_net_income >= 0),
  existing_monthly_emis numeric(12,2) not null default 0 check (existing_monthly_emis >= 0),
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on co_applicants (application_id);

create table income_records (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  co_applicant_id uuid references co_applicants(id) on delete cascade, -- null = primary applicant
  employment_type text not null check (employment_type in
    ('salaried','self_employed_professional','self_employed_business','nri_salaried')),
  employer_or_business text not null,
  monthly_net_income numeric(12,2) not null check (monthly_net_income >= 0),
  other_monthly_income numeric(12,2) not null default 0 check (other_monthly_income >= 0),
  years_in_current_work numeric(4,1) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index income_one_primary on income_records (application_id) where co_applicant_id is null;

create table liability_records (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  liability_type text not null check (liability_type in ('home_loan','car_loan','personal_loan','credit_card','education_loan','business_loan','other')),
  lender_name text,
  monthly_emi numeric(12,2) not null check (monthly_emi >= 0),
  outstanding_amount numeric(14,2) not null default 0 check (outstanding_amount >= 0),
  created_at timestamptz not null default now()
);
create index on liability_records (application_id);

create table property_details (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references applications(id) on delete cascade,
  property_identified boolean not null,
  property_type text check (property_type in ('apartment','independent_house','villa','plot','commercial','other')),
  construction_stage text check (construction_stage in ('ready','under_construction','plot_only','existing_home')),
  seller_type text check (seller_type in ('builder','resale','development_authority','self_construction','not_applicable')),
  city text,
  state text,
  pincode text check (pincode is null or pincode ~ '^[1-9][0-9]{5}$'),
  estimated_value numeric(14,2) check (estimated_value > 0),
  down_payment numeric(14,2) not null default 0 check (down_payment >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per uploaded file version; latest non-deleted version per doc_type is current.
create table application_documents (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  co_applicant_id uuid references co_applicants(id) on delete cascade,
  doc_type text not null,
  version int not null default 1,
  storage_key text not null unique,
  original_filename text not null,
  mime_type text not null,
  size_bytes int not null check (size_bytes > 0),
  sha256 text not null,
  scan_status text not null default 'pending' check (scan_status in ('pending','clean','infected','error')),
  review_status text not null default 'pending' check (review_status in ('pending','accepted','rejected')),
  review_note text,
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  uploaded_by uuid not null references profiles(id),
  retention_until date,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  unique nulls not distinct (application_id, doc_type, co_applicant_id, version)
);
create index on application_documents (application_id, doc_type);

create table application_status_history (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  from_status text,
  to_status text not null,
  source text not null check (source in ('customer','platform','staff','lender')),
  actor_user_id uuid references profiles(id),
  note text,
  created_at timestamptz not null default now()
);
create index on application_status_history (application_id, created_at);

create table application_assignments (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  assignee_user_id uuid not null references profiles(id),
  assigned_by uuid references profiles(id),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create unique index one_active_assignment on application_assignments (application_id) where active;

-- Pending actions shown to the customer with who is responsible for them.
create table application_tasks (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  title text not null,
  detail text,
  responsible text not null check (responsible in ('customer','platform','lender')),
  doc_type text,
  status text not null default 'open' check (status in ('open','done','cancelled')),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index on application_tasks (application_id, status);

create table application_notes (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  author_user_id uuid not null references profiles(id),
  body text not null check (length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

------------------------------------------------------------------ lender integration
create table lender_submissions (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null references applications(id) on delete cascade,
  partner_id uuid not null references lender_partners(id),
  idempotency_key text not null unique,
  status text not null default 'pending' check (status in ('pending','accepted','rejected','failed')),
  external_reference text,
  correlation_id text not null,
  attempts int not null default 0,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (application_id, partner_id)
);

create table lender_status_events (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references lender_submissions(id) on delete cascade,
  application_id uuid not null references applications(id) on delete cascade,
  external_event_id text not null,
  lender_status text not null,
  mapped_status text,
  message text,
  occurred_at timestamptz not null,
  received_at timestamptz not null default now(),
  unique (submission_id, external_event_id)
);

create table integration_webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null,
  event_id text not null,
  signature_valid boolean not null,
  payload jsonb not null,
  status text not null default 'received' check (status in ('received','processed','rejected','failed')),
  error text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, event_id)
);

------------------------------------------------------------------ notifications & support
create table notification_preferences (
  user_id uuid primary key references profiles(id) on delete cascade,
  sms boolean not null default true,
  email boolean not null default true,
  whatsapp boolean not null default false, -- opt-in only
  draft_reminders boolean not null default false, -- opt-in only
  updated_at timestamptz not null default now()
);

create table notification_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references profiles(id) on delete set null,
  application_id uuid references applications(id) on delete set null,
  channel text not null check (channel in ('sms','email','whatsapp')),
  template_key text not null,
  template_version int not null,
  dedupe_key text not null unique,
  status text not null default 'queued' check (status in ('queued','sent','mock_sent','failed','suppressed')),
  suppressed_reason text,
  provider text not null,
  provider_message_id text,
  attempts int not null default 0,
  last_error text,
  -- Redacted preview only; never amounts, ID numbers or document details.
  preview text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on notification_logs (status, created_at desc);

create table support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_no text not null unique default ('T' || to_char(now(), 'YYMMDD') || '-' || substr(md5(random()::text), 1, 5)),
  user_id uuid not null references profiles(id) on delete cascade,
  application_id uuid references applications(id) on delete set null,
  category text not null check (category in ('application','documents','eligibility','technical','complaint','other')),
  subject text not null check (length(subject) between 3 and 200),
  status text not null default 'open' check (status in ('open','in_progress','waiting_on_customer','resolved','closed')),
  priority text not null default 'normal' check (priority in ('low','normal','high')),
  assigned_to uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on support_tickets (status, created_at desc);

create table support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references support_tickets(id) on delete cascade,
  author_user_id uuid not null references profiles(id),
  author_kind text not null check (author_kind in ('customer','staff')),
  body text not null check (length(body) between 1 and 5000),
  internal boolean not null default false,
  created_at timestamptz not null default now()
);

create table partner_referrals (
  id uuid primary key default gen_random_uuid(),
  referral_code text not null,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  landing_path text,
  user_id uuid references profiles(id) on delete set null,
  application_id uuid references applications(id) on delete set null,
  created_at timestamptz not null default now()
);
create index on partner_referrals (referral_code, created_at);

------------------------------------------------------------------ audit (append-only)
create table audit_logs (
  id bigint generated always as identity primary key,
  actor_user_id uuid,
  actor_roles text[] not null default '{}',
  action text not null,
  entity_type text not null,
  entity_id text,
  application_id uuid,
  -- Never put document contents, tokens, OTPs or ID numbers here.
  metadata jsonb not null default '{}',
  correlation_id text,
  created_at timestamptz not null default now()
);
create index on audit_logs (application_id, created_at desc);
create index on audit_logs (actor_user_id, created_at desc);
create index on audit_logs (action, created_at desc);

create or replace function project_loanapp.block_audit_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs is append-only';
end $$;
create trigger audit_logs_no_update before update or delete on audit_logs
  for each row execute function project_loanapp.block_audit_mutation();

------------------------------------------------------------------ updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles','lender_partners','lender_products','applications','applicants','co_applicants',
    'income_records','property_details','lender_submissions','notification_logs','support_tickets']
  loop
    execute format('create trigger %I_updated before update on %I for each row execute function project_loanapp.set_updated_at()', t, t);
  end loop;
end $$;

------------------------------------------------------------------ lender-decision guard
-- Decision statuses may only be set from a lender status event, never by staff
-- or platform code. This is the database-level guarantee that a lender decision
-- is not fabricated from an internal status.
create or replace function project_loanapp.guard_lender_decision() returns trigger
language plpgsql as $$
begin
  if new.status is distinct from old.status
     and new.status in ('lender_review','approved','declined','disbursed')
     and coalesce(current_setting('app.status_source', true), '') <> 'lender' then
    raise exception 'status % can only be set from an authorised lender update', new.status
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger applications_guard_decision before update on applications
  for each row execute function project_loanapp.guard_lender_decision();

insert into schema_migrations (filename, checksum) values ('0002_tables.sql', '7a5f5f4389906d5395a4089ae36931ad62fa1ea000566b4e66479d2dfb0f583f');

-- ===== 0003_rls.sql =====
-- Row-level security. The app role is not the table owner, so these policies
-- apply to every query the web app makes. Frontend filtering is never relied on.

------------------------------------------------------------------ helper predicates
-- SECURITY DEFINER so they can read user_roles/assignments without recursion;
-- search_path pinned to prevent hijacking.

create or replace function project_loanapp.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select exists (
    select 1 from user_roles ur
    where ur.user_id = project_loanapp.current_user_id() and ur.role = any(roles)
  )
$$;

create or replace function project_loanapp.is_staff() returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select exists (select 1 from user_roles where user_id = project_loanapp.current_user_id())
$$;

create or replace function project_loanapp.owns_application(p_app uuid) returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select exists (select 1 from applications a where a.id = p_app and a.user_id = project_loanapp.current_user_id())
$$;

create or replace function project_loanapp.is_assigned(p_app uuid) returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select exists (
    select 1 from application_assignments x
    where x.application_id = p_app and x.active and x.assignee_user_id = project_loanapp.current_user_id()
  )
$$;

create or replace function project_loanapp.is_unassigned(p_app uuid) returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select not exists (select 1 from application_assignments x where x.application_id = p_app and x.active)
$$;

-- Staff who may SEE an application's non-document data.
create or replace function project_loanapp.staff_can_view_application(p_app uuid) returns boolean
language sql stable as $$
  select project_loanapp.has_role('super_admin','operations_manager','auditor','document_reviewer','support_agent')
      or (project_loanapp.has_role('loan_officer') and (project_loanapp.is_assigned(p_app) or project_loanapp.is_unassigned(p_app)))
$$;

create or replace function project_loanapp.can_view_application(p_app uuid) returns boolean
language sql stable as $$
  select project_loanapp.is_system() or project_loanapp.owns_application(p_app) or project_loanapp.staff_can_view_application(p_app)
$$;

-- Staff who may CHANGE an application (status, tasks, info requests).
create or replace function project_loanapp.staff_can_edit_application(p_app uuid) returns boolean
language sql stable as $$
  select project_loanapp.has_role('super_admin','operations_manager')
      or (project_loanapp.has_role('loan_officer') and project_loanapp.is_assigned(p_app))
$$;

-- Document access is narrower: support agents are deliberately excluded.
create or replace function project_loanapp.can_view_documents(p_app uuid) returns boolean
language sql stable as $$
  select project_loanapp.is_system()
      or project_loanapp.owns_application(p_app)
      or project_loanapp.has_role('super_admin','operations_manager','document_reviewer','auditor')
      or (project_loanapp.has_role('loan_officer') and project_loanapp.is_assigned(p_app))
$$;

------------------------------------------------------------------ enable RLS everywhere
do $$
declare t text;
begin
  foreach t in array array[
    'profiles','user_roles','auth_otp_challenges','auth_sessions','user_consents','data_requests',
    'lender_partners','lender_products','rate_history','product_eligibility_rules',
    'applications','applicants','co_applicants','income_records','liability_records','property_details',
    'application_documents','application_status_history','application_assignments','application_tasks',
    'application_notes','lender_submissions','lender_status_events','integration_webhook_events',
    'notification_preferences','notification_logs','support_tickets','support_ticket_messages',
    'partner_referrals','audit_logs','user_roles_catalog']
  loop
    execute format('alter table %I enable row level security', t);
  end loop;
end $$;

------------------------------------------------------------------ identity
create policy roles_catalog_read on user_roles_catalog for select using (true);

create policy profiles_select on profiles for select
  using (id = project_loanapp.current_user_id() or project_loanapp.is_staff() or project_loanapp.is_system());
create policy profiles_insert on profiles for insert with check (project_loanapp.is_system());
create policy profiles_update on profiles for update
  using (id = project_loanapp.current_user_id() or project_loanapp.is_system() or project_loanapp.has_role('super_admin'))
  with check (id = project_loanapp.current_user_id() or project_loanapp.is_system() or project_loanapp.has_role('super_admin'));

create policy roles_select on user_roles for select
  using (user_id = project_loanapp.current_user_id() or project_loanapp.is_staff() or project_loanapp.is_system());
create policy roles_write on user_roles for all
  using (project_loanapp.has_role('super_admin') or project_loanapp.is_system())
  with check (project_loanapp.has_role('super_admin') or project_loanapp.is_system());

create policy otp_system on auth_otp_challenges for all using (project_loanapp.is_system()) with check (project_loanapp.is_system());
create policy sessions_system on auth_sessions for all using (project_loanapp.is_system()) with check (project_loanapp.is_system());
create policy sessions_own_select on auth_sessions for select using (user_id = project_loanapp.current_user_id());

create policy consents_select on user_consents for select using (
  user_id = project_loanapp.current_user_id() or project_loanapp.is_system()
  or project_loanapp.has_role('super_admin','operations_manager','auditor')
  or (application_id is not null and project_loanapp.staff_can_view_application(application_id)));
create policy consents_insert on user_consents for insert with check (user_id = project_loanapp.current_user_id() or project_loanapp.is_system());
create policy consents_withdraw on user_consents for update
  using (user_id = project_loanapp.current_user_id()) with check (user_id = project_loanapp.current_user_id());

create policy data_requests_own on data_requests for select
  using (user_id = project_loanapp.current_user_id() or project_loanapp.has_role('super_admin','operations_manager','auditor'));
create policy data_requests_insert on data_requests for insert with check (user_id = project_loanapp.current_user_id());
create policy data_requests_resolve on data_requests for update
  using (project_loanapp.has_role('super_admin','operations_manager')) with check (project_loanapp.has_role('super_admin','operations_manager'));

------------------------------------------------------------------ lender catalogue (public read)
create policy partners_read on lender_partners for select using (true);
create policy partners_write on lender_partners for all
  using (project_loanapp.has_role('super_admin','partner_manager')) with check (project_loanapp.has_role('super_admin','partner_manager'));
create policy products_read on lender_products for select using (true);
create policy products_write on lender_products for all
  using (project_loanapp.has_role('super_admin','partner_manager')) with check (project_loanapp.has_role('super_admin','partner_manager'));
create policy rates_read on rate_history for select using (true);
create policy rates_insert on rate_history for insert with check (project_loanapp.has_role('super_admin','partner_manager'));
create policy elig_read on product_eligibility_rules for select using (true);
create policy elig_write on product_eligibility_rules for all
  using (project_loanapp.has_role('super_admin','partner_manager')) with check (project_loanapp.has_role('super_admin','partner_manager'));

------------------------------------------------------------------ applications
-- Direct ownership check first so INSERT ... RETURNING sees the new row.
create policy applications_select on applications for select
  using (user_id = project_loanapp.current_user_id() or project_loanapp.can_view_application(id));
create policy applications_insert on applications for insert with check (user_id = project_loanapp.current_user_id());
create policy applications_update on applications for update
  using (user_id = project_loanapp.current_user_id() or project_loanapp.staff_can_edit_application(id) or project_loanapp.is_system())
  with check (user_id = project_loanapp.current_user_id() or project_loanapp.staff_can_edit_application(id) or project_loanapp.is_system());

-- Child tables of an application share one pattern: view with the parent,
-- write as the owner (customer data entry) or as editing staff.
do $$
declare t text;
begin
  foreach t in array array['applicants','co_applicants','income_records','liability_records','property_details']
  loop
    execute format('create policy %1$s_select on %1$I for select using (project_loanapp.can_view_application(application_id))', t);
    execute format('create policy %1$s_write on %1$I for all
      using (project_loanapp.owns_application(application_id) or project_loanapp.staff_can_edit_application(application_id))
      with check (project_loanapp.owns_application(application_id) or project_loanapp.staff_can_edit_application(application_id))', t);
  end loop;
end $$;

create policy docs_select on application_documents for select using (project_loanapp.can_view_documents(application_id));
create policy docs_insert on application_documents for insert
  with check (project_loanapp.owns_application(application_id) and uploaded_by = project_loanapp.current_user_id());
create policy docs_update on application_documents for update
  using (project_loanapp.owns_application(application_id) or project_loanapp.is_system()
         or project_loanapp.has_role('super_admin','operations_manager','document_reviewer'))
  with check (project_loanapp.owns_application(application_id) or project_loanapp.is_system()
         or project_loanapp.has_role('super_admin','operations_manager','document_reviewer'));

create policy history_select on application_status_history for select using (project_loanapp.can_view_application(application_id));
create policy history_insert on application_status_history for insert with check (
  project_loanapp.is_system() or (project_loanapp.owns_application(application_id) and source = 'customer')
  or (project_loanapp.staff_can_edit_application(application_id) and source = 'staff'));

create policy assign_select on application_assignments for select using (project_loanapp.is_staff());
create policy assign_write on application_assignments for all
  using (project_loanapp.has_role('super_admin','operations_manager'))
  with check (project_loanapp.has_role('super_admin','operations_manager'));

create policy tasks_select on application_tasks for select using (project_loanapp.can_view_application(application_id));
create policy tasks_insert on application_tasks for insert
  with check (project_loanapp.is_system() or project_loanapp.staff_can_edit_application(application_id)
              or project_loanapp.has_role('document_reviewer'));
create policy tasks_update on application_tasks for update
  using (project_loanapp.is_system() or project_loanapp.owns_application(application_id) or project_loanapp.staff_can_edit_application(application_id)
         or project_loanapp.has_role('document_reviewer'))
  with check (project_loanapp.is_system() or project_loanapp.owns_application(application_id) or project_loanapp.staff_can_edit_application(application_id)
         or project_loanapp.has_role('document_reviewer'));

-- Internal notes are never visible to the customer.
create policy notes_select on application_notes for select using (project_loanapp.staff_can_view_application(application_id));
create policy notes_insert on application_notes for insert with check (
  author_user_id = project_loanapp.current_user_id()
  and (project_loanapp.staff_can_edit_application(application_id) or project_loanapp.has_role('document_reviewer')));

------------------------------------------------------------------ lender integration
create policy subs_select on lender_submissions for select using (project_loanapp.can_view_application(application_id));
create policy subs_write on lender_submissions for all
  using (project_loanapp.is_system() or project_loanapp.staff_can_edit_application(application_id))
  with check (project_loanapp.is_system() or project_loanapp.staff_can_edit_application(application_id));
create policy lse_select on lender_status_events for select using (project_loanapp.can_view_application(application_id));
create policy lse_insert on lender_status_events for insert with check (project_loanapp.is_system());
create policy webhooks_system on integration_webhook_events for all
  using (project_loanapp.is_system() or project_loanapp.has_role('super_admin','operations_manager','auditor'))
  with check (project_loanapp.is_system());

------------------------------------------------------------------ notifications
create policy prefs_own on notification_preferences for all
  using (user_id = project_loanapp.current_user_id() or project_loanapp.is_system())
  with check (user_id = project_loanapp.current_user_id() or project_loanapp.is_system());
create policy notif_select on notification_logs for select
  using (user_id = project_loanapp.current_user_id() or project_loanapp.is_system()
         or project_loanapp.has_role('super_admin','operations_manager','support_agent','auditor'));
create policy notif_write on notification_logs for all using (project_loanapp.is_system()) with check (project_loanapp.is_system());

------------------------------------------------------------------ support
create policy tickets_select on support_tickets for select
  using (user_id = project_loanapp.current_user_id() or project_loanapp.has_role('super_admin','operations_manager','support_agent','auditor'));
create policy tickets_insert on support_tickets for insert with check (user_id = project_loanapp.current_user_id());
create policy tickets_update on support_tickets for update
  using (user_id = project_loanapp.current_user_id() or project_loanapp.has_role('super_admin','operations_manager','support_agent'))
  with check (user_id = project_loanapp.current_user_id() or project_loanapp.has_role('super_admin','operations_manager','support_agent'));

create policy ticket_msgs_select on support_ticket_messages for select using (
  project_loanapp.has_role('super_admin','operations_manager','support_agent','auditor')
  or (not internal and exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = project_loanapp.current_user_id())));
create policy ticket_msgs_insert on support_ticket_messages for insert with check (
  author_user_id = project_loanapp.current_user_id() and (
    (author_kind = 'customer' and not internal
      and exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = project_loanapp.current_user_id()))
    or (author_kind = 'staff' and project_loanapp.has_role('super_admin','operations_manager','support_agent'))));

------------------------------------------------------------------ referrals & audit
create policy referrals_insert on partner_referrals for insert with check (true); -- anonymous attribution capture; rows hold no personal data
create policy referrals_select on partner_referrals for select
  using (project_loanapp.has_role('super_admin','operations_manager','partner_manager','auditor'));
create policy referrals_link on partner_referrals for update using (project_loanapp.is_system()) with check (project_loanapp.is_system());

create policy audit_insert on audit_logs for insert
  with check (project_loanapp.is_system() or actor_user_id = project_loanapp.current_user_id());
create policy audit_select on audit_logs for select
  using (project_loanapp.has_role('super_admin','operations_manager','auditor'));

------------------------------------------------------------------ grants for the app role

insert into schema_migrations (filename, checksum) values ('0003_rls.sql', '8e9257cb5b1d8c121a373b0763071a57da0d5a39a80071b8a131fb4cb8a28c9b');

-- ===== 0004_policy_additions.sql =====
-- Customers may discard their own unsubmitted drafts (nothing has been shared yet).
create policy applications_delete_draft on applications for delete
  using (user_id = project_loanapp.current_user_id() and status = 'draft');

-- Retention purge job runs as system.
create policy applications_system_delete on applications for delete using (project_loanapp.is_system());
create policy docs_system_delete on application_documents for delete using (project_loanapp.is_system());

insert into schema_migrations (filename, checksum) values ('0004_policy_additions.sql', '0203554497acb7ad7589af63646d0a7df57f9141df00db3e9cad61484814407a');

-- ===== 0005_more_loan_types.sql =====
-- Adds personal, MSME business, plot purchase and agricultural land loans,
-- a self-declared credit profile, and business / land details.
-- Safe on a database that already has data: only widens constraints and adds columns/tables.

------------------------------------------------------------------ purposes and tenure
alter table applications drop constraint applications_loan_purpose_check;
alter table applications add constraint applications_loan_purpose_check check (loan_purpose in (
  'purchase','construction','plot_construction','renovation','balance_transfer','top_up','loan_against_property',
  'plot_purchase','agricultural_land','personal','msme_business'));

-- Personal and business loans can be shorter than a year.
alter table applications drop constraint applications_tenure_months_check;
alter table applications add constraint applications_tenure_months_check check (tenure_months between 6 and 480);

------------------------------------------------------------------ self-declared credit profile
-- What the applicant TELLS us. Never a bureau result; no credit report is pulled.
alter table applications
  add column credit_score_band text check (credit_score_band in ('750_plus','700_749','650_699','below_650','no_history','unknown')),
  add column credit_concerns text[] not null default '{}',
  add column loan_use text check (loan_use is null or length(loan_use) <= 60);

------------------------------------------------------------------ land details
alter table property_details drop constraint property_details_property_type_check;
alter table property_details add constraint property_details_property_type_check check (property_type in (
  'apartment','independent_house','villa','plot','commercial','agricultural_land','other'));
alter table property_details
  add column land_area_acres numeric(10,2) check (land_area_acres is null or land_area_acres > 0),
  add column applicant_is_agriculturist boolean;

------------------------------------------------------------------ MSME business details
create table business_details (
  id uuid primary key default gen_random_uuid(),
  application_id uuid not null unique references applications(id) on delete cascade,
  business_name text not null check (length(business_name) between 2 and 150),
  constitution text not null check (constitution in ('proprietorship','partnership','llp','private_limited','other')),
  industry text not null check (industry in ('manufacturing','trading','services','agriculture_allied','other')),
  years_in_business numeric(4,1) not null check (years_in_business >= 0),
  annual_turnover numeric(14,2) not null check (annual_turnover >= 0),
  annual_net_profit numeric(14,2),
  udyam_registered boolean not null,
  gst_registered boolean not null,
  -- Whether the applicant can offer property as security (affects product fit, not shown to lenders as a promise).
  collateral_available boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger business_details_updated before update on business_details for each row execute function project_loanapp.set_updated_at();

alter table business_details enable row level security;
create policy business_details_select on business_details for select using (project_loanapp.can_view_application(application_id));
create policy business_details_write on business_details for all
  using (project_loanapp.owns_application(application_id) or project_loanapp.staff_can_edit_application(application_id))
  with check (project_loanapp.owns_application(application_id) or project_loanapp.staff_can_edit_application(application_id));

------------------------------------------------------------------ products
alter table lender_products add column considers_low_credit_score boolean not null default false;

insert into schema_migrations (filename, checksum) values ('0005_more_loan_types.sql', '5c942692092718d8a083a683defc8048d90e2460f23050da847ff9dafc7ec99f');

-- ===== 0006_access_shadow_and_single_role.sql =====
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
create or replace function project_loanapp.sync_access_app_owner() returns trigger
language plpgsql security definer set search_path = project_loanapp, pg_temp as $$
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
  for each row execute function project_loanapp.sync_access_app_owner();

create or replace function project_loanapp.sync_access_assignment() returns trigger
language plpgsql security definer set search_path = project_loanapp, pg_temp as $$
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
  for each row execute function project_loanapp.sync_access_assignment();

create or replace function project_loanapp.sync_access_staff_role() returns trigger
language plpgsql security definer set search_path = project_loanapp, pg_temp as $$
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
  for each row execute function project_loanapp.sync_access_staff_role();

------------------------------------------------------------------ helpers read the lookups
create or replace function project_loanapp.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select exists (select 1 from access_staff_role r where r.user_id = project_loanapp.current_user_id() and r.role = any(roles))
$$;

create or replace function project_loanapp.is_staff() returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select exists (select 1 from access_staff_role where user_id = project_loanapp.current_user_id())
$$;

create or replace function project_loanapp.owns_application(p_app uuid) returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select exists (select 1 from access_app_owner o where o.application_id = p_app and o.user_id = project_loanapp.current_user_id())
$$;

create or replace function project_loanapp.is_assigned(p_app uuid) returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select exists (select 1 from access_assignment x where x.application_id = p_app and x.assignee_user_id = project_loanapp.current_user_id())
$$;

create or replace function project_loanapp.is_unassigned(p_app uuid) returns boolean
language sql stable security definer set search_path = project_loanapp, pg_temp as $$
  select not exists (select 1 from access_assignment x where x.application_id = p_app)
$$;

------------------------------------------------------------------ catalogue: allow trusted server jobs
drop policy partners_write on lender_partners;
create policy partners_write on lender_partners for all
  using (project_loanapp.is_system() or project_loanapp.has_role('super_admin','partner_manager'))
  with check (project_loanapp.is_system() or project_loanapp.has_role('super_admin','partner_manager'));
drop policy products_write on lender_products;
create policy products_write on lender_products for all
  using (project_loanapp.is_system() or project_loanapp.has_role('super_admin','partner_manager'))
  with check (project_loanapp.is_system() or project_loanapp.has_role('super_admin','partner_manager'));
drop policy rates_insert on rate_history;
create policy rates_insert on rate_history for insert
  with check (project_loanapp.is_system() or project_loanapp.has_role('super_admin','partner_manager'));
drop policy elig_write on product_eligibility_rules;
create policy elig_write on product_eligibility_rules for all
  using (project_loanapp.is_system() or project_loanapp.has_role('super_admin','partner_manager'))
  with check (project_loanapp.is_system() or project_loanapp.has_role('super_admin','partner_manager'));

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

insert into schema_migrations (filename, checksum) values ('0006_access_shadow_and_single_role.sql', 'f0f5dea2f24335577d432b57f2da9195e2a28827cfb82259c3e693fae2fbf18b');

-- ===== 0007_single_role_lockdown.sql =====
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

insert into schema_migrations (filename, checksum) values ('0007_single_role_lockdown.sql', '69e5b120745f2253eb9229ce7b9ebe6dc296f776f14869365e8161dda2a90818');

-- ===== 0008_seo.sql =====
-- Self-service SEO, managed from the admin panel (no developer needed).
--  seo_settings       site-wide defaults, search-engine verification codes, IndexNow key
--  seo_pages          per-URL overrides for any public page (title, description, keywords, content block, FAQs)
--  seo_landing_pages  keyword landing pages created from the admin, served at /<slug>
--  seo_keywords       the search phrases being targeted and the page each one is assigned to
--  seo_index_requests log of "index now" submissions

-- The catalogue has no insert policy; on single-role hosts RLS is forced on the
-- owner too, so lift it for this one insert and restore it straight after.
alter table user_roles_catalog no force row level security;
insert into user_roles_catalog (role, description) values
  ('seo_manager', 'Manages page titles, descriptions, keywords, landing pages and indexing')
on conflict (role) do nothing;
do $$
begin
  if coalesce(current_setting('loanapp.single_role', true), '') = 'on' then
    alter table user_roles_catalog force row level security;
  end if;
end $$;

create table seo_settings (
  id int primary key default 1 check (id = 1),
  site_name text check (site_name is null or length(site_name) <= 60),
  title_template text check (title_template is null or (length(title_template) <= 80 and position('%s' in title_template) > 0)),
  default_title text check (default_title is null or length(default_title) <= 120),
  default_description text check (default_description is null or length(default_description) <= 320),
  default_og_image_url text check (default_og_image_url is null or default_og_image_url ~ '^https://'),
  google_verification text check (google_verification is null or google_verification ~ '^[A-Za-z0-9_-]{10,100}$'),
  bing_verification text check (bing_verification is null or bing_verification ~ '^[A-Za-z0-9_-]{10,100}$'),
  indexnow_key text check (indexnow_key is null or indexnow_key ~ '^[a-f0-9]{32}$'),
  robots_disallow text[] not null default '{}',
  organization_name text check (organization_name is null or length(organization_name) <= 120),
  organization_logo_url text check (organization_logo_url is null or organization_logo_url ~ '^https://'),
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);
insert into seo_settings (id) values (1);

create table seo_pages (
  path text primary key check (path ~ '^/[a-z0-9/_-]*$' and length(path) <= 200),
  title text check (title is null or length(title) <= 120),
  description text check (description is null or length(description) <= 320),
  focus_keyword text check (focus_keyword is null or length(focus_keyword) <= 100),
  keywords text[] not null default '{}',
  canonical_url text check (canonical_url is null or canonical_url ~ '^(https://|/)'),
  og_image_url text check (og_image_url is null or og_image_url ~ '^https://'),
  noindex boolean not null default false,
  -- Optional admin-written section shown at the foot of the page (plain text; no HTML).
  content_heading text check (content_heading is null or length(content_heading) <= 120),
  content_body text check (content_body is null or length(content_body) <= 20000),
  faqs jsonb not null default '[]' check (jsonb_typeof(faqs) = 'array'),
  updated_by uuid references profiles(id),
  updated_at timestamptz not null default now()
);

create table seo_landing_pages (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 80),
  focus_keyword text not null check (length(focus_keyword) between 2 and 100),
  title text not null check (length(title) between 5 and 120),
  description text not null check (length(description) between 20 and 320),
  heading text not null check (length(heading) between 5 and 120),
  intro text not null default '' check (length(intro) <= 2000),
  body text not null default '' check (length(body) <= 30000),
  faqs jsonb not null default '[]' check (jsonb_typeof(faqs) = 'array'),
  cta_label text check (cta_label is null or length(cta_label) <= 40),
  cta_href text check (cta_href is null or cta_href ~ '^/[a-z0-9/_?=&-]*$'),
  published boolean not null default false,
  created_by uuid references profiles(id),
  updated_by uuid references profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table seo_keywords (
  id uuid primary key default gen_random_uuid(),
  keyword text not null check (length(keyword) between 2 and 100),
  target_path text check (target_path is null or target_path ~ '^/[a-z0-9/_-]*$'),
  notes text check (notes is null or length(notes) <= 500),
  created_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create unique index seo_keywords_unique on seo_keywords (lower(keyword));

create table seo_index_requests (
  id bigint generated always as identity primary key,
  url text not null,
  engine text not null check (engine in ('indexnow', 'google_search_console')),
  status text not null check (status in ('submitted', 'failed', 'opened')),
  http_status int,
  message text,
  requested_by uuid references profiles(id),
  created_at timestamptz not null default now()
);
create index on seo_index_requests (created_at desc);

create trigger seo_settings_updated before update on seo_settings for each row execute function project_loanapp.set_updated_at();
create trigger seo_pages_updated before update on seo_pages for each row execute function project_loanapp.set_updated_at();
create trigger seo_landing_pages_updated before update on seo_landing_pages for each row execute function project_loanapp.set_updated_at();

alter table seo_settings enable row level security;
alter table seo_pages enable row level security;
alter table seo_landing_pages enable row level security;
alter table seo_keywords enable row level security;
alter table seo_index_requests enable row level security;

-- Public pages need to read SEO data for anonymous visitors.
create policy seo_settings_read on seo_settings for select using (true);
create policy seo_settings_write on seo_settings for update
  using (project_loanapp.has_role('super_admin', 'seo_manager')) with check (project_loanapp.has_role('super_admin', 'seo_manager'));

create policy seo_pages_read on seo_pages for select using (true);
create policy seo_pages_write on seo_pages for all
  using (project_loanapp.has_role('super_admin', 'seo_manager')) with check (project_loanapp.has_role('super_admin', 'seo_manager'));

create policy seo_landing_read on seo_landing_pages for select
  using (published or project_loanapp.has_role('super_admin', 'seo_manager'));
create policy seo_landing_write on seo_landing_pages for all
  using (project_loanapp.has_role('super_admin', 'seo_manager')) with check (project_loanapp.has_role('super_admin', 'seo_manager'));

create policy seo_keywords_all on seo_keywords for all
  using (project_loanapp.has_role('super_admin', 'seo_manager')) with check (project_loanapp.has_role('super_admin', 'seo_manager'));

create policy seo_index_read on seo_index_requests for select using (project_loanapp.has_role('super_admin', 'seo_manager'));
create policy seo_index_insert on seo_index_requests for insert
  with check (project_loanapp.has_role('super_admin', 'seo_manager') and requested_by = project_loanapp.current_user_id());


-- Single-role hosts (AapStack): the owner role must also obey these policies,
-- and nothing else may read the new tables directly.
do $$
declare t text; r record; s text := current_schema();
begin
  if coalesce(current_setting('loanapp.single_role', true), '') <> 'on' then
    return;
  end if;
  foreach t in array array['seo_settings', 'seo_pages', 'seo_landing_pages', 'seo_keywords', 'seo_index_requests'] loop
    execute format('alter table %I force row level security', t);
    execute format('revoke all on %I from public', t);
    for r in select distinct grantee from information_schema.role_table_grants
             where table_schema = s and table_name = t and grantee not in (current_user, 'PUBLIC') loop
      execute format('revoke all on %I from %I', t, r.grantee);
    end loop;
  end loop;
end $$;

insert into schema_migrations (filename, checksum) values ('0008_seo.sql', '9555ebfedbbadb693898e79a5cf7bfbc786ad5a9ca85e878d52b5c66cc1f8d1d');

-- ===== 0009_seo_index_queue.sql =====
-- Automatic search-engine notifications (IndexNow).
-- Publishing, changing or deleting a page queues its URL; the background job
-- sends the queue in one batched request and backs off when IndexNow answers
-- 429 (too many requests), instead of failing and asking someone to click again.

create table seo_index_queue (
  url text primary key check (url ~ '^https?://' and length(url) <= 2000),
  reason text not null check (reason in ('added', 'updated', 'removed', 'resubmit')),
  queued_at timestamptz not null default now(),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_status int,
  last_error text
);
create index on seo_index_queue (next_attempt_at);

-- When each URL was last accepted, so "send all" doesn't resend unchanged pages
-- (repeat submissions are a common cause of 429).
create table seo_index_sent (
  url text primary key,
  sent_at timestamptz not null default now()
);

alter table seo_index_queue enable row level security;
alter table seo_index_sent enable row level security;

-- Any staff change that affects public pages (SEO edits, lender catalogue) may queue URLs;
-- the background job (system) sends them.
-- Staff may read the queue (public page addresses only): ON CONFLICT DO UPDATE needs it.
create policy seo_queue_read on seo_index_queue for select
  using (project_loanapp.is_system() or project_loanapp.is_staff());
create policy seo_queue_insert on seo_index_queue for insert
  with check (project_loanapp.is_system() or project_loanapp.is_staff());
create policy seo_queue_update on seo_index_queue for update
  using (project_loanapp.is_system() or project_loanapp.is_staff()) with check (project_loanapp.is_system() or project_loanapp.is_staff());
create policy seo_queue_delete on seo_index_queue for delete using (project_loanapp.is_system());

create policy seo_sent_read on seo_index_sent for select
  using (project_loanapp.is_system() or project_loanapp.has_role('super_admin', 'seo_manager'));
create policy seo_sent_write on seo_index_sent for all using (project_loanapp.is_system()) with check (project_loanapp.is_system());

-- The job logs batch results and may create the IndexNow key on first use.
create policy seo_index_system_insert on seo_index_requests for insert with check (project_loanapp.is_system());
create policy seo_settings_system_update on seo_settings for update using (project_loanapp.is_system()) with check (project_loanapp.is_system());


do $$
declare t text; r record; s text := current_schema();
begin
  if coalesce(current_setting('loanapp.single_role', true), '') <> 'on' then
    return;
  end if;
  foreach t in array array['seo_index_queue', 'seo_index_sent'] loop
    execute format('alter table %I force row level security', t);
    execute format('revoke all on %I from public', t);
    for r in select distinct grantee from information_schema.role_table_grants
             where table_schema = s and table_name = t and grantee not in (current_user, 'PUBLIC') loop
      execute format('revoke all on %I from %I', t, r.grantee);
    end loop;
  end loop;
end $$;

insert into schema_migrations (filename, checksum) values ('0009_seo_index_queue.sql', 'b4978d104d0f16906c08c31ff478085239027cfd40464cd6fe1e644e6b3ccaea');

-- ===== Illustrative lender catalogue (fictional; unpublish or replace in Operations > Lenders) =====
select set_config('app.system', 'on', true);
INSERT INTO project_loanapp.lender_partners (id, name, lender_type, website, authorization_status, integration_status, adapter_key, display_allowed, notes, created_at, updated_at) VALUES ('fe5e56e6-a708-437d-898f-ddf1e5efb552', 'Sandbox Lender (Demo)', 'sandbox', NULL, 'sandbox', 'sandbox', 'sandbox', true, 'Fictional demo lender. Replace with authorised partners before launch.', '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.lender_partners (id, name, lender_type, website, authorization_status, integration_status, adapter_key, display_allowed, notes, created_at, updated_at) VALUES ('38c47d6f-ecb1-4add-813b-807a5d28df87', 'Illustrative Bank A', 'bank', NULL, 'not_authorized', 'none', NULL, true, 'Fictional demo lender. Replace with authorised partners before launch.', '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.lender_partners (id, name, lender_type, website, authorization_status, integration_status, adapter_key, display_allowed, notes, created_at, updated_at) VALUES ('6a241644-69ea-446e-9c39-83215ae99edf', 'Illustrative Housing Finance B', 'housing_finance_company', NULL, 'not_authorized', 'none', NULL, true, 'Fictional demo lender. Replace with authorised partners before launch.', '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.lender_partners (id, name, lender_type, website, authorization_status, integration_status, adapter_key, display_allowed, notes, created_at, updated_at) VALUES ('74250fee-e894-41cb-9f96-08927995a301', 'Illustrative NBFC C', 'nbfc', NULL, 'not_authorized', 'none', NULL, true, 'Fictional demo lender. Replace with authorised partners before launch.', '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.lender_partners (id, name, lender_type, website, authorization_status, integration_status, adapter_key, display_allowed, notes, created_at, updated_at) VALUES ('40d469ee-bde0-4f61-b362-714f6255e5dd', 'Illustrative Small Finance Bank D', 'bank', NULL, 'not_authorized', 'none', NULL, true, 'Fictional demo lender. Replace with authorised partners before launch.', '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('72110408-8d85-4abb-a6a4-03b6cbb64600', 'fe5e56e6-a708-437d-898f-ddf1e5efb552', 'Sandbox Home Loan', '{purchase,construction,plot_construction,renovation,balance_transfer,top_up}', '{salaried,self_employed_professional,self_employed_business,nri_salaried}', 500000.00, 50000000.00, 12, 360, 'floating', 0.500, 5000.00, 25000.00, 0.00, 'Sandbox data. No prepayment charge modelled on floating rate.', 'Sandbox product used to exercise the end-to-end submission flow.', '{identity_proof,address_proof,income_proof,bank_statements,property_documents}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('78025c76-9420-42f2-af5b-0b412033b0ff', '38c47d6f-ecb1-4add-813b-807a5d28df87', 'Home Purchase Loan', '{purchase,construction,balance_transfer,top_up}', '{salaried,self_employed_professional,nri_salaried}', 1000000.00, 100000000.00, 60, 360, 'floating', 0.350, 2000.00, 10000.00, 3000.00, 'Illustrative: no charge on floating-rate prepayment by individuals.', 'Illustrative product for comparison demos only.', '{identity_proof,address_proof,salary_slips,bank_statements,property_documents}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('fee91af8-c767-46b2-8483-75d8fbb968ef', '6a241644-69ea-446e-9c39-83215ae99edf', 'Self-Employed Home Loan', '{purchase,construction,plot_construction,renovation}', '{self_employed_professional,self_employed_business,salaried}', 500000.00, 30000000.00, 36, 300, 'floating', 1.000, 5000.00, NULL, 0.00, 'Illustrative: no charge on floating rate; charges may apply on fixed.', 'Illustrative product for comparison demos only.', '{identity_proof,address_proof,itr,business_financials,bank_statements,property_documents}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('1a433cc2-97b8-4932-bbcc-6eba6e52f905', '74250fee-e894-41cb-9f96-08927995a301', 'Loan Against Property', '{loan_against_property,top_up}', '{salaried,self_employed_professional,self_employed_business,nri_salaried}', 1000000.00, 50000000.00, 12, 180, 'floating', 1.000, 10000.00, 100000.00, 5000.00, 'Illustrative: lender-specific charges may apply.', 'Illustrative product for comparison demos only.', '{identity_proof,address_proof,income_proof,bank_statements,property_documents}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('a7dea76f-086f-40b7-998e-0ff0c633352f', '6a241644-69ea-446e-9c39-83215ae99edf', 'Fixed-Rate Home Loan', '{purchase,balance_transfer}', '{salaried}', 1000000.00, 20000000.00, 60, 240, 'fixed', 0.500, 5000.00, 20000.00, 0.00, 'Illustrative: a prepayment charge may apply on fixed-rate loans.', 'Illustrative product for comparison demos only.', '{identity_proof,address_proof,salary_slips,bank_statements,property_documents}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('0f98e24f-5466-4f8e-a5d2-fdacf348cec9', '38c47d6f-ecb1-4add-813b-807a5d28df87', 'Personal Loan', '{personal}', '{salaried,self_employed_professional}', 50000.00, 4000000.00, 12, 60, 'fixed', 1.500, 2000.00, NULL, 0.00, 'Illustrative: part-prepayment allowed after 12 EMIs; a charge may apply.', 'Illustrative product for comparison demos only.', '{identity_proof,address_proof,salary_slips,bank_statements}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('85da7d2e-9f86-4ecf-a047-300ef11c8fed', '74250fee-e894-41cb-9f96-08927995a301', 'Flexible Personal Loan', '{personal}', '{salaried,self_employed_professional,self_employed_business,nri_salaried}', 25000.00, 1000000.00, 6, 48, 'fixed', 2.500, 1500.00, NULL, 0.00, 'Illustrative: lender-specific charges may apply.', 'Illustrative product for comparison demos only.', '{identity_proof,address_proof,bank_statements}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', true);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('4fa7dd96-dfb1-4b41-97d0-2c9e3d7534b4', '74250fee-e894-41cb-9f96-08927995a301', 'MSME Business Loan', '{msme_business}', '{self_employed_business,self_employed_professional}', 100000.00, 5000000.00, 12, 60, 'fixed', 2.000, 5000.00, NULL, 0.00, 'Illustrative: lender-specific charges may apply.', 'Illustrative product for comparison demos only.', '{udyam_certificate,gst_returns,business_bank_statements,itr,business_financials}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('0ffe09c5-0e26-494a-9097-4c93836fbe38', '40d469ee-bde0-4f61-b362-714f6255e5dd', 'Micro Enterprise Loan', '{msme_business}', '{self_employed_business}', 50000.00, 1000000.00, 12, 48, 'fixed', 2.000, 1000.00, 20000.00, 0.00, 'Illustrative: lender-specific charges may apply.', 'Illustrative product for comparison demos only.', '{udyam_certificate,business_bank_statements,business_proof}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', true);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('a788b848-093e-4285-a10b-2831058da95b', '6a241644-69ea-446e-9c39-83215ae99edf', 'Plot Purchase Loan', '{plot_purchase}', '{salaried,self_employed_professional,self_employed_business,nri_salaried}', 500000.00, 10000000.00, 12, 180, 'floating', 0.750, 5000.00, 25000.00, 0.00, 'Illustrative: no charge on floating-rate prepayment by individuals.', 'Illustrative product for comparison demos only.', '{identity_proof,address_proof,income_proof,bank_statements,plot_title_documents}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('3d5044a4-e8a9-4905-a924-952151ce72dd', '40d469ee-bde0-4f61-b362-714f6255e5dd', 'Agricultural Land Purchase Loan', '{agricultural_land}', '{self_employed_business,self_employed_professional,salaried}', 200000.00, 5000000.00, 24, 120, 'floating', 1.000, 2500.00, 25000.00, 0.00, 'Illustrative: lender-specific charges may apply.', 'Illustrative product for comparison demos only.', '{identity_proof,land_records,encumbrance_certificate,agricultural_income_proof}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', false);
INSERT INTO project_loanapp.lender_products (id, partner_id, name, purposes, applicant_types, min_amount, max_amount, min_tenure_months, max_tenure_months, rate_type, processing_fee_percent, processing_fee_min, processing_fee_max, other_flat_fees, prepayment_note, eligibility_summary, required_documents, data_status, is_published, created_at, updated_at, considers_low_credit_score) VALUES ('5259cd87-3ee7-428b-8d16-5df3b2697a87', '40d469ee-bde0-4f61-b362-714f6255e5dd', 'Home Loan for Thin or Low Credit Histories', '{purchase,construction}', '{salaried,self_employed_professional,self_employed_business,nri_salaried}', 500000.00, 7500000.00, 60, 300, 'floating', 1.000, 5000.00, 30000.00, 0.00, 'Illustrative: no charge on floating-rate prepayment by individuals.', 'Illustrative product for comparison demos only.', '{identity_proof,address_proof,income_proof,bank_statements,property_documents}', 'illustrative', true, '2026-12-28 09:44:39.291414+00', '2026-12-28 09:44:39.291414+00', true);
INSERT INTO project_loanapp.product_eligibility_rules (id, product_id, version, rules, enabled, source_url, verified_on, created_at) VALUES ('3367e3a3-25bb-467e-917e-55af2c9b4e9a', NULL, 'platform-default-2026-10', '{"see": "packages/finance DEFAULT_RULES"}', true, NULL, NULL, '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('ab9c62fa-0305-4102-9a92-b235d638f22e', '72110408-8d85-4abb-a6a4-03b6cbb64600', 8.600, 9.600, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('136fd052-ab72-46ef-afe3-73ee3cb2c1d3', '78025c76-9420-42f2-af5b-0b412033b0ff', 8.450, 9.850, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('9405eac6-3a5b-4e9e-93f1-dd14ef9415be', 'fee91af8-c767-46b2-8483-75d8fbb968ef', 8.900, 10.750, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('48ea815e-7875-4fca-8cb6-bd85c230e7cf', '1a433cc2-97b8-4932-bbcc-6eba6e52f905', 9.750, 12.500, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('82079ee0-abc8-48ca-b4cf-cba1878f386d', 'a7dea76f-086f-40b7-998e-0ff0c633352f', 9.400, 10.200, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('a0725d46-2ad3-4fec-915d-3a046d8fd076', '0f98e24f-5466-4f8e-a5d2-fdacf348cec9', 10.750, 16.000, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('4f2d7383-f81c-4b84-9260-8ddef5dd4ee3', '85da7d2e-9f86-4ecf-a047-300ef11c8fed', 15.000, 26.000, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('fe2a333f-3246-4983-9177-b73ae450b40c', '4fa7dd96-dfb1-4b41-97d0-2c9e3d7534b4', 14.000, 22.000, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('ad119da1-7b0d-4237-917a-a23e09a9a1b1', '0ffe09c5-0e26-494a-9097-4c93836fbe38', 16.000, 24.000, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('1cfa8cd8-6a9a-4313-ab2e-b29ace16558d', 'a788b848-093e-4285-a10b-2831058da95b', 9.250, 11.500, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('bddc1f2b-017a-48f4-a20e-d69a6a6c6937', '3d5044a4-e8a9-4905-a924-952151ce72dd', 9.500, 12.500, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');
INSERT INTO project_loanapp.rate_history (id, product_id, rate_min_percent, rate_max_percent, effective_from, source_url, verified_on, verified_by, note, created_at) VALUES ('d00f1a63-d4d9-46ef-8242-4aed613c8980', '5259cd87-3ee7-428b-8d16-5df3b2697a87', 10.500, 13.500, '2026-12-28', NULL, NULL, NULL, 'Illustrative demo rate. No source; not a real offer.', '2026-12-28 09:44:39.291414+00');

commit;
