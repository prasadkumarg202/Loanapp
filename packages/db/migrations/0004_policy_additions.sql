-- Customers may discard their own unsubmitted drafts (nothing has been shared yet).
create policy applications_delete_draft on applications for delete
  using (user_id = app.current_user_id() and status = 'draft');

-- Retention purge job runs as system.
create policy applications_system_delete on applications for delete using (app.is_system());
create policy docs_system_delete on application_documents for delete using (app.is_system());
