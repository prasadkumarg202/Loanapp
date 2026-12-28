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
  using (app.is_system() or app.is_staff());
create policy seo_queue_insert on seo_index_queue for insert
  with check (app.is_system() or app.is_staff());
create policy seo_queue_update on seo_index_queue for update
  using (app.is_system() or app.is_staff()) with check (app.is_system() or app.is_staff());
create policy seo_queue_delete on seo_index_queue for delete using (app.is_system());

create policy seo_sent_read on seo_index_sent for select
  using (app.is_system() or app.has_role('super_admin', 'seo_manager'));
create policy seo_sent_write on seo_index_sent for all using (app.is_system()) with check (app.is_system());

-- The job logs batch results and may create the IndexNow key on first use.
create policy seo_index_system_insert on seo_index_requests for insert with check (app.is_system());
create policy seo_settings_system_update on seo_settings for update using (app.is_system()) with check (app.is_system());

grant select, insert, update, delete on seo_index_queue, seo_index_sent to {{APP_ROLE}};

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
