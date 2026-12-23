-- Core tables. UUID keys, FK constraints, timestamps, explicit ownership.

------------------------------------------------------------------ identity
create table profiles (
  id uuid primary key default gen_random_uuid(),
  phone text not null unique check (phone ~ '^\+91[6-9][0-9]{9}$'),
  full_name text,
  email citext,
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
  email citext,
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

create or replace function app.block_audit_mutation() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_logs is append-only';
end $$;
create trigger audit_logs_no_update before update or delete on audit_logs
  for each row execute function app.block_audit_mutation();

------------------------------------------------------------------ updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['profiles','lender_partners','lender_products','applications','applicants','co_applicants',
    'income_records','property_details','lender_submissions','notification_logs','support_tickets']
  loop
    execute format('create trigger %I_updated before update on %I for each row execute function app.set_updated_at()', t, t);
  end loop;
end $$;

------------------------------------------------------------------ lender-decision guard
-- Decision statuses may only be set from a lender status event, never by staff
-- or platform code. This is the database-level guarantee that a lender decision
-- is not fabricated from an internal status.
create or replace function app.guard_lender_decision() returns trigger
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
  for each row execute function app.guard_lender_decision();
