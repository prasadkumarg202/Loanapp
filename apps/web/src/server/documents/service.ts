import "server-only";
import { randomUUID } from "node:crypto";
import { one, withTx } from "@loanapp/db";
import { DOC_TYPES, UPLOAD_LIMITS } from "@/lib/documents";
import { audit } from "../audit";
import { sha256, signToken, verifyToken } from "../crypto";
import { reevaluateDocuments, AppError, type Actor } from "../applications/service";
import { scanner, sniffType } from "../storage/scanner";
import { storage } from "../storage/storage";

export const UPLOAD_TOKEN_TTL = 5 * 60;
export const DOWNLOAD_TOKEN_TTL = 2 * 60;

/** Statuses during which the customer may still add or replace documents. */
const UPLOADABLE = ["draft", "submitted", "documents_pending", "documents_received", "verification_in_progress", "additional_info_requested", "submitted_to_lender", "lender_review"];

/**
 * Step 1 of an upload: a short-lived token bound to user + application + document type.
 * With S3/R2 this is where a presigned PUT URL would be issued instead.
 */
export async function createUploadIntent(user: Actor, applicationId: string, docType: string): Promise<{ token: string; expiresIn: number }> {
  if (!DOC_TYPES[docType]) throw new AppError("Unknown document type", "validation");
  const ok = await withTx({ userId: user.id }, (tx) =>
    one<{ status: string }>(tx, "select status from applications where id = $1 and user_id = $2", [applicationId, user.id]),
  );
  if (!ok) throw new AppError("Application not found", "not_found");
  if (!UPLOADABLE.includes(ok.status)) throw new AppError("Documents can't be added to this application any more", "invalid_state");
  return {
    token: signToken("upload", { u: user.id, a: applicationId, d: docType, n: randomUUID() }, UPLOAD_TOKEN_TTL),
    expiresIn: UPLOAD_TOKEN_TTL,
  };
}

function safeFilename(name: string, ext: string): string {
  const base = name.replace(/\.[^.]*$/, "").normalize("NFKD").replace(/[^\w.-]+/g, "_").replace(/_+/g, "_").slice(0, 80) || "document";
  return `${base}.${ext}`;
}

export type UploadOutcome =
  | { ok: true; documentId: string; version: number; scan: "clean" }
  | { ok: false; error: string; code: "expired" | "invalid_token" | "too_large" | "bad_type" | "infected" | "scan_error" | "empty" };

/** Step 2: validate token, content type (by magic bytes), size and malware scan, then store privately. */
export async function uploadWithIntent(userId: string, token: string, file: { name: string; bytes: Buffer }): Promise<UploadOutcome> {
  const v = verifyToken<{ u: string; a: string; d: string }>("upload", token);
  if (!v.ok) return { ok: false, code: v.reason === "expired" ? "expired" : "invalid_token", error: v.reason === "expired" ? "Upload link expired. Please try again." : "Upload could not be verified." };
  if (v.payload.u !== userId) return { ok: false, code: "invalid_token", error: "Upload could not be verified." };
  if (file.bytes.length === 0) return { ok: false, code: "empty", error: "The file is empty." };
  if (file.bytes.length > UPLOAD_LIMITS.maxBytes) return { ok: false, code: "too_large", error: "Files must be 10 MB or smaller." };

  const mime = sniffType(file.bytes);
  const allowed = UPLOAD_LIMITS.allowed.find((a) => a.mime === mime);
  if (!mime || !allowed) return { ok: false, code: "bad_type", error: "Only PDF, JPG and PNG files are accepted." };

  const scan = await scanner().scan(file.bytes);
  const { a: applicationId, d: docType } = v.payload;
  if (scan.status !== "clean") {
    await withTx({ userId }, (tx) =>
      audit(tx, { actorUserId: userId, action: scan.status === "infected" ? "document.rejected_malware" : "document.scan_error", entityType: "application", entityId: applicationId, applicationId, metadata: { docType, scanner: scanner().name } }),
    );
    return scan.status === "infected"
      ? { ok: false, code: "infected", error: "This file failed our security scan and was not saved. Please upload a clean copy." }
      : { ok: false, code: "scan_error", error: "We couldn't scan this file right now. Please try again shortly." };
  }

  const storageKey = `applications/${applicationId}/${docType}/${randomUUID()}.${allowed.ext}`;
  await storage().put(storageKey, file.bytes, mime);
  try {
    const row = await withTx({ userId }, async (tx) => {
      const next = await one<{ v: number }>(
        tx,
        "select coalesce(max(version), 0) + 1 as v from application_documents where application_id = $1 and doc_type = $2 and co_applicant_id is null",
        [applicationId, docType],
      );
      const inserted = await one<{ id: string; version: number }>(
        tx,
        `insert into application_documents (application_id, doc_type, version, storage_key, original_filename, mime_type,
           size_bytes, sha256, scan_status, uploaded_by, retention_until)
         values ($1,$2,$3,$4,$5,$6,$7,$8,'clean',$9,(now() + interval '8 years')::date) returning id, version`,
        [applicationId, docType, next!.v, storageKey, safeFilename(file.name, allowed.ext), mime, file.bytes.length, sha256(file.bytes), userId],
      );
      await audit(tx, { actorUserId: userId, action: "document.upload", entityType: "document", entityId: inserted!.id, applicationId, metadata: { docType, version: inserted!.version, bytes: file.bytes.length } });
      return inserted!;
    });
    await reevaluateDocuments(applicationId, userId);
    return { ok: true, documentId: row.id, version: row.version, scan: "clean" };
  } catch (e) {
    await storage().delete(storageKey).catch(() => undefined);
    throw e;
  }
}

/** Issue a 2-minute signed link, only if RLS lets this user see the document row. */
export async function createDownloadUrl(user: Actor, documentId: string): Promise<string> {
  const doc = await withTx({ userId: user.id }, (tx) =>
    one<{ id: string }>(tx, "select id from application_documents where id = $1 and deleted_at is null and scan_status = 'clean'", [documentId]),
  );
  if (!doc) throw new AppError("Document not found", "not_found");
  return `/api/documents/${documentId}?t=${signToken("download", { u: user.id, doc: documentId }, DOWNLOAD_TOKEN_TTL)}`;
}

export type DownloadOutcome =
  | { ok: true; bytes: Buffer; mime: string; filename: string }
  | { ok: false; status: 403 | 404 | 410 };

export async function readForDownload(user: Actor, documentId: string, token: string): Promise<DownloadOutcome> {
  const v = verifyToken<{ u: string; doc: string }>("download", token);
  if (!v.ok) return { ok: false, status: v.reason === "expired" ? 410 : 403 };
  if (v.payload.u !== user.id || v.payload.doc !== documentId) return { ok: false, status: 403 };
  // RLS decides visibility again at read time (roles may have changed since the link was issued).
  const doc = await withTx({ userId: user.id }, async (tx) => {
    const d = await one<{ storage_key: string; mime_type: string; original_filename: string; application_id: string; doc_type: string }>(
      tx,
      "select storage_key, mime_type, original_filename, application_id, doc_type from application_documents where id = $1 and deleted_at is null and scan_status = 'clean'",
      [documentId],
    );
    if (d) await audit(tx, { actorUserId: user.id, actorRoles: user.roles, action: "document.download", entityType: "document", entityId: documentId, applicationId: d.application_id, metadata: { docType: d.doc_type } });
    return d;
  });
  if (!doc) return { ok: false, status: 404 };
  return { ok: true, bytes: await storage().get(doc.storage_key), mime: doc.mime_type, filename: doc.original_filename };
}

/** Customers can remove a version that hasn't been reviewed yet (soft delete, file kept until retention purge). */
export async function removeOwnDocument(user: Actor, documentId: string) {
  const appId = await withTx({ userId: user.id }, async (tx) => {
    const d = await one<{ application_id: string }>(
      tx,
      `update application_documents d set deleted_at = now()
       from applications a where d.id = $1 and a.id = d.application_id and a.user_id = $2
         and d.review_status = 'pending' and d.deleted_at is null
       returning d.application_id`,
      [documentId, user.id],
    );
    if (!d) throw new AppError("Only documents awaiting review can be removed", "invalid_state");
    await audit(tx, { actorUserId: user.id, action: "document.remove", entityType: "document", entityId: documentId, applicationId: d.application_id });
    return d.application_id;
  });
  await reevaluateDocuments(appId, user.id);
}
