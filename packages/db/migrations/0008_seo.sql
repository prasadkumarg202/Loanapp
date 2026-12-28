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

create trigger seo_settings_updated before update on seo_settings for each row execute function app.set_updated_at();
create trigger seo_pages_updated before update on seo_pages for each row execute function app.set_updated_at();
create trigger seo_landing_pages_updated before update on seo_landing_pages for each row execute function app.set_updated_at();

alter table seo_settings enable row level security;
alter table seo_pages enable row level security;
alter table seo_landing_pages enable row level security;
alter table seo_keywords enable row level security;
alter table seo_index_requests enable row level security;

-- Public pages need to read SEO data for anonymous visitors.
create policy seo_settings_read on seo_settings for select using (true);
create policy seo_settings_write on seo_settings for update
  using (app.has_role('super_admin', 'seo_manager')) with check (app.has_role('super_admin', 'seo_manager'));

create policy seo_pages_read on seo_pages for select using (true);
create policy seo_pages_write on seo_pages for all
  using (app.has_role('super_admin', 'seo_manager')) with check (app.has_role('super_admin', 'seo_manager'));

create policy seo_landing_read on seo_landing_pages for select
  using (published or app.has_role('super_admin', 'seo_manager'));
create policy seo_landing_write on seo_landing_pages for all
  using (app.has_role('super_admin', 'seo_manager')) with check (app.has_role('super_admin', 'seo_manager'));

create policy seo_keywords_all on seo_keywords for all
  using (app.has_role('super_admin', 'seo_manager')) with check (app.has_role('super_admin', 'seo_manager'));

create policy seo_index_read on seo_index_requests for select using (app.has_role('super_admin', 'seo_manager'));
create policy seo_index_insert on seo_index_requests for insert
  with check (app.has_role('super_admin', 'seo_manager') and requested_by = app.current_user_id());

grant select, insert, update, delete on seo_settings, seo_pages, seo_landing_pages, seo_keywords, seo_index_requests to {{APP_ROLE}};
grant usage, select on all sequences in schema public to {{APP_ROLE}};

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
