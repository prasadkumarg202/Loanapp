import "server-only";
import { many, withTx } from "@/server/db";
import { audit } from "./audit";
import { notify, retryFailedNotifications } from "./notifications/service";
import { processIndexQueue } from "./seo/indexing";
import { storage } from "./storage/storage";

/** Draft reminders: opt-in only, at most one per draft per ISO week, only for drafts idle 3+ days. */
export async function sendDraftReminders(): Promise<number> {
  const drafts = await withTx({ system: true }, (tx) =>
    many<{ id: string; reference_no: string; user_id: string; week: string }>(
      tx,
      `select a.id, a.reference_no, a.user_id, to_char(now(), 'IYYY-IW') as week
       from applications a join notification_preferences np on np.user_id = a.user_id and np.draft_reminders
       join profiles p on p.id = a.user_id and p.deleted_at is null
       where a.status = 'draft' and a.updated_at < now() - interval '3 days' and a.created_at > now() - interval '60 days'`,
    ),
  );
  for (const d of drafts) {
    await notify("draft_reminder", { ref: d.reference_no }, { userId: d.user_id, applicationId: d.id, dedupeKey: `draft:${d.id}:${d.week}` });
  }
  return drafts.length;
}

/** Hard-delete records and files whose retention period has ended. */
export async function purgeExpired(): Promise<{ applications: number; files: number }> {
  const store = storage();
  const expiredDocs = await withTx({ system: true }, (tx) =>
    many<{ id: string; storage_key: string }>(
      tx,
      `select d.id, d.storage_key from application_documents d join applications a on a.id = d.application_id
       where (a.retention_until is not null and a.retention_until < current_date)
          or (d.deleted_at is not null and d.deleted_at < now() - interval '30 days')`,
    ),
  );
  for (const d of expiredDocs) await store.delete(d.storage_key);
  const removed = await withTx({ system: true }, async (tx) => {
    await tx.query("delete from application_documents where id = any($1::uuid[])", [expiredDocs.map((d) => d.id)]);
    const apps = await tx.query("delete from applications where retention_until is not null and retention_until < current_date");
    // Abandoned drafts: nothing was shared; remove after 180 days idle.
    const drafts = await tx.query("delete from applications where status = 'draft' and updated_at < now() - interval '180 days'");
    await tx.query("delete from auth_otp_challenges where created_at < now() - interval '1 day'");
    await tx.query("delete from auth_sessions where expires_at < now() - interval '30 days' or revoked_at < now() - interval '30 days'");
    const n = (apps.rowCount ?? 0) + (drafts.rowCount ?? 0);
    if (n || expiredDocs.length) {
      await audit(tx, { actorUserId: null, action: "retention.purge", entityType: "system", metadata: { applications: n, files: expiredDocs.length } });
    }
    return n;
  });
  return { applications: removed, files: expiredDocs.length };
}

export async function runAllJobs() {
  const notifications = await retryFailedNotifications();
  const reminders = await sendDraftReminders();
  const purge = await purgeExpired();
  // Search-engine notifications; a failure here must not stop the other jobs.
  const indexing = await processIndexQueue().then((r) => r.state, (e: Error) => `error: ${e.message}`);
  return { notifications, reminders, purge, indexing };
}
