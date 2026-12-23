-- Row-level security. The app role is not the table owner, so these policies
-- apply to every query the web app makes. Frontend filtering is never relied on.
-- {{APP_ROLE}} is substituted by the migration runner (env APP_DB_ROLE).

------------------------------------------------------------------ helper predicates
-- SECURITY DEFINER so they can read user_roles/assignments without recursion;
-- search_path pinned to prevent hijacking.

create or replace function app.has_role(variadic roles text[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from user_roles ur
    where ur.user_id = app.current_user_id() and ur.role = any(roles)
  )
$$;

create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from user_roles where user_id = app.current_user_id())
$$;

create or replace function app.owns_application(p_app uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (select 1 from applications a where a.id = p_app and a.user_id = app.current_user_id())
$$;

create or replace function app.is_assigned(p_app uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from application_assignments x
    where x.application_id = p_app and x.active and x.assignee_user_id = app.current_user_id()
  )
$$;

create or replace function app.is_unassigned(p_app uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select not exists (select 1 from application_assignments x where x.application_id = p_app and x.active)
$$;

-- Staff who may SEE an application's non-document data.
create or replace function app.staff_can_view_application(p_app uuid) returns boolean
language sql stable as $$
  select app.has_role('super_admin','operations_manager','auditor','document_reviewer','support_agent')
      or (app.has_role('loan_officer') and (app.is_assigned(p_app) or app.is_unassigned(p_app)))
$$;

create or replace function app.can_view_application(p_app uuid) returns boolean
language sql stable as $$
  select app.is_system() or app.owns_application(p_app) or app.staff_can_view_application(p_app)
$$;

-- Staff who may CHANGE an application (status, tasks, info requests).
create or replace function app.staff_can_edit_application(p_app uuid) returns boolean
language sql stable as $$
  select app.has_role('super_admin','operations_manager')
      or (app.has_role('loan_officer') and app.is_assigned(p_app))
$$;

-- Document access is narrower: support agents are deliberately excluded.
create or replace function app.can_view_documents(p_app uuid) returns boolean
language sql stable as $$
  select app.is_system()
      or app.owns_application(p_app)
      or app.has_role('super_admin','operations_manager','document_reviewer','auditor')
      or (app.has_role('loan_officer') and app.is_assigned(p_app))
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
  using (id = app.current_user_id() or app.is_staff() or app.is_system());
create policy profiles_insert on profiles for insert with check (app.is_system());
create policy profiles_update on profiles for update
  using (id = app.current_user_id() or app.is_system() or app.has_role('super_admin'))
  with check (id = app.current_user_id() or app.is_system() or app.has_role('super_admin'));

create policy roles_select on user_roles for select
  using (user_id = app.current_user_id() or app.is_staff() or app.is_system());
create policy roles_write on user_roles for all
  using (app.has_role('super_admin') or app.is_system())
  with check (app.has_role('super_admin') or app.is_system());

create policy otp_system on auth_otp_challenges for all using (app.is_system()) with check (app.is_system());
create policy sessions_system on auth_sessions for all using (app.is_system()) with check (app.is_system());
create policy sessions_own_select on auth_sessions for select using (user_id = app.current_user_id());

create policy consents_select on user_consents for select using (
  user_id = app.current_user_id() or app.is_system()
  or app.has_role('super_admin','operations_manager','auditor')
  or (application_id is not null and app.staff_can_view_application(application_id)));
create policy consents_insert on user_consents for insert with check (user_id = app.current_user_id() or app.is_system());
create policy consents_withdraw on user_consents for update
  using (user_id = app.current_user_id()) with check (user_id = app.current_user_id());

create policy data_requests_own on data_requests for select
  using (user_id = app.current_user_id() or app.has_role('super_admin','operations_manager','auditor'));
create policy data_requests_insert on data_requests for insert with check (user_id = app.current_user_id());
create policy data_requests_resolve on data_requests for update
  using (app.has_role('super_admin','operations_manager')) with check (app.has_role('super_admin','operations_manager'));

------------------------------------------------------------------ lender catalogue (public read)
create policy partners_read on lender_partners for select using (true);
create policy partners_write on lender_partners for all
  using (app.has_role('super_admin','partner_manager')) with check (app.has_role('super_admin','partner_manager'));
create policy products_read on lender_products for select using (true);
create policy products_write on lender_products for all
  using (app.has_role('super_admin','partner_manager')) with check (app.has_role('super_admin','partner_manager'));
create policy rates_read on rate_history for select using (true);
create policy rates_insert on rate_history for insert with check (app.has_role('super_admin','partner_manager'));
create policy elig_read on product_eligibility_rules for select using (true);
create policy elig_write on product_eligibility_rules for all
  using (app.has_role('super_admin','partner_manager')) with check (app.has_role('super_admin','partner_manager'));

------------------------------------------------------------------ applications
-- Direct ownership check first so INSERT ... RETURNING sees the new row.
create policy applications_select on applications for select
  using (user_id = app.current_user_id() or app.can_view_application(id));
create policy applications_insert on applications for insert with check (user_id = app.current_user_id());
create policy applications_update on applications for update
  using (user_id = app.current_user_id() or app.staff_can_edit_application(id) or app.is_system())
  with check (user_id = app.current_user_id() or app.staff_can_edit_application(id) or app.is_system());

-- Child tables of an application share one pattern: view with the parent,
-- write as the owner (customer data entry) or as editing staff.
do $$
declare t text;
begin
  foreach t in array array['applicants','co_applicants','income_records','liability_records','property_details']
  loop
    execute format('create policy %1$s_select on %1$I for select using (app.can_view_application(application_id))', t);
    execute format('create policy %1$s_write on %1$I for all
      using (app.owns_application(application_id) or app.staff_can_edit_application(application_id))
      with check (app.owns_application(application_id) or app.staff_can_edit_application(application_id))', t);
  end loop;
end $$;

create policy docs_select on application_documents for select using (app.can_view_documents(application_id));
create policy docs_insert on application_documents for insert
  with check (app.owns_application(application_id) and uploaded_by = app.current_user_id());
create policy docs_update on application_documents for update
  using (app.owns_application(application_id) or app.is_system()
         or app.has_role('super_admin','operations_manager','document_reviewer'))
  with check (app.owns_application(application_id) or app.is_system()
         or app.has_role('super_admin','operations_manager','document_reviewer'));

create policy history_select on application_status_history for select using (app.can_view_application(application_id));
create policy history_insert on application_status_history for insert with check (
  app.is_system() or (app.owns_application(application_id) and source = 'customer')
  or (app.staff_can_edit_application(application_id) and source = 'staff'));

create policy assign_select on application_assignments for select using (app.is_staff());
create policy assign_write on application_assignments for all
  using (app.has_role('super_admin','operations_manager'))
  with check (app.has_role('super_admin','operations_manager'));

create policy tasks_select on application_tasks for select using (app.can_view_application(application_id));
create policy tasks_insert on application_tasks for insert
  with check (app.is_system() or app.staff_can_edit_application(application_id)
              or app.has_role('document_reviewer'));
create policy tasks_update on application_tasks for update
  using (app.is_system() or app.owns_application(application_id) or app.staff_can_edit_application(application_id)
         or app.has_role('document_reviewer'))
  with check (app.is_system() or app.owns_application(application_id) or app.staff_can_edit_application(application_id)
         or app.has_role('document_reviewer'));

-- Internal notes are never visible to the customer.
create policy notes_select on application_notes for select using (app.staff_can_view_application(application_id));
create policy notes_insert on application_notes for insert with check (
  author_user_id = app.current_user_id()
  and (app.staff_can_edit_application(application_id) or app.has_role('document_reviewer')));

------------------------------------------------------------------ lender integration
create policy subs_select on lender_submissions for select using (app.can_view_application(application_id));
create policy subs_write on lender_submissions for all
  using (app.is_system() or app.staff_can_edit_application(application_id))
  with check (app.is_system() or app.staff_can_edit_application(application_id));
create policy lse_select on lender_status_events for select using (app.can_view_application(application_id));
create policy lse_insert on lender_status_events for insert with check (app.is_system());
create policy webhooks_system on integration_webhook_events for all
  using (app.is_system() or app.has_role('super_admin','operations_manager','auditor'))
  with check (app.is_system());

------------------------------------------------------------------ notifications
create policy prefs_own on notification_preferences for all
  using (user_id = app.current_user_id() or app.is_system())
  with check (user_id = app.current_user_id() or app.is_system());
create policy notif_select on notification_logs for select
  using (user_id = app.current_user_id() or app.is_system()
         or app.has_role('super_admin','operations_manager','support_agent','auditor'));
create policy notif_write on notification_logs for all using (app.is_system()) with check (app.is_system());

------------------------------------------------------------------ support
create policy tickets_select on support_tickets for select
  using (user_id = app.current_user_id() or app.has_role('super_admin','operations_manager','support_agent','auditor'));
create policy tickets_insert on support_tickets for insert with check (user_id = app.current_user_id());
create policy tickets_update on support_tickets for update
  using (user_id = app.current_user_id() or app.has_role('super_admin','operations_manager','support_agent'))
  with check (user_id = app.current_user_id() or app.has_role('super_admin','operations_manager','support_agent'));

create policy ticket_msgs_select on support_ticket_messages for select using (
  app.has_role('super_admin','operations_manager','support_agent','auditor')
  or (not internal and exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = app.current_user_id())));
create policy ticket_msgs_insert on support_ticket_messages for insert with check (
  author_user_id = app.current_user_id() and (
    (author_kind = 'customer' and not internal
      and exists (select 1 from support_tickets t where t.id = ticket_id and t.user_id = app.current_user_id()))
    or (author_kind = 'staff' and app.has_role('super_admin','operations_manager','support_agent'))));

------------------------------------------------------------------ referrals & audit
create policy referrals_insert on partner_referrals for insert with check (true); -- anonymous attribution capture; rows hold no personal data
create policy referrals_select on partner_referrals for select
  using (app.has_role('super_admin','operations_manager','partner_manager','auditor'));
create policy referrals_link on partner_referrals for update using (app.is_system()) with check (app.is_system());

create policy audit_insert on audit_logs for insert
  with check (app.is_system() or actor_user_id = app.current_user_id());
create policy audit_select on audit_logs for select
  using (app.has_role('super_admin','operations_manager','auditor'));

------------------------------------------------------------------ grants for the app role
grant usage on schema public, app to {{APP_ROLE}};
grant select, insert, update, delete on all tables in schema public to {{APP_ROLE}};
revoke update, delete, truncate on audit_logs from {{APP_ROLE}};
revoke insert, update, delete on user_roles_catalog from {{APP_ROLE}};
grant usage, select on all sequences in schema public to {{APP_ROLE}};
grant execute on all functions in schema app to {{APP_ROLE}};
