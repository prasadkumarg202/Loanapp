"use server";
import { revalidatePath } from "next/cache";
import { AppError } from "@/server/applications/service";
import { requireUser } from "@/server/auth/session";
import { createDownloadUrl, createUploadIntent, removeOwnDocument } from "@/server/documents/service";

type R<T> = { ok: true; value: T } | { ok: false; error: string };

export async function uploadIntentAction(applicationId: string, docType: string): Promise<R<string>> {
  const user = await requireUser();
  try {
    return { ok: true, value: (await createUploadIntent(user, applicationId, docType)).token };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function downloadUrlAction(documentId: string): Promise<R<string>> {
  const user = await requireUser();
  try {
    return { ok: true, value: await createDownloadUrl(user, documentId) };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
}

export async function removeDocumentAction(documentId: string, path: string): Promise<R<null>> {
  const user = await requireUser();
  try {
    await removeOwnDocument(user, documentId);
  } catch (e) {
    if (e instanceof AppError) return { ok: false, error: e.message };
    throw e;
  }
  revalidatePath(path);
  return { ok: true, value: null };
}
