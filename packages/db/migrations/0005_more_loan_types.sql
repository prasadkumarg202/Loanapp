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
create trigger business_details_updated before update on business_details for each row execute function app.set_updated_at();

alter table business_details enable row level security;
create policy business_details_select on business_details for select using (app.can_view_application(application_id));
create policy business_details_write on business_details for all
  using (app.owns_application(application_id) or app.staff_can_edit_application(application_id))
  with check (app.owns_application(application_id) or app.staff_can_edit_application(application_id));
grant select, insert, update, delete on business_details to {{APP_ROLE}};

------------------------------------------------------------------ products
alter table lender_products add column considers_low_credit_score boolean not null default false;
