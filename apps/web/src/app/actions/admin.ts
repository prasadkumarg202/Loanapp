"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { APPLICATION_STATUSES, STAFF_ROLES, type ApplicationStatus } from "@/lib/domain";
import { DOC_TYPES } from "@/lib/documents";
import {
  addNote,
  addRateRecord,
  assignApplication,
  completeAccountDeletion,
  grantRole,
  requestInformation,
  revokeRole,
  reviewDocument,
  setProductLowScore,
  setProductPublished,
  staffReplyTicket,
  staffTransition,
  updatePartnerStatus,
} from "@/server/admin/service";
import { AppError } from "@/server/applications/service";
import { normalizeIndianMobile } from "@/server/auth/otp";
import { requireStaff } from "@/server/auth/session";
import { simulateSandboxEvent, submitToLender } from "@/server/lenders/service";

export type AdminState = { ok?: boolean; message?: string };

async function run(path: string, fn: (actor: Awaited<ReturnType<typeof requireStaff>>) => Promise<string | void>): Promise<AdminState> {
  const actor = await requireStaff();
  try {
    const msg = await fn(actor);
    revalidatePath(path);
    return { ok: true, message: msg || "Saved." };
  } catch (e) {
    if (e instanceof AppError) return { ok: false, message: e.message };
    const code = (e as { code?: string }).code;
    if (code === "42501") return { ok: false, message: "Not permitted for your role or assignment." };
    if (code === "23514") return { ok: false, message: (e as Error).message };
    throw e;
  }
}

const statusSchema = z.enum(APPLICATION_STATUSES);

export async function statusAction(appId: string, _: AdminState, f: FormData) {
  return run(`/admin/applications/${appId}`, async (a) => {
    const to = statusSchema.parse(f.get("to")) as ApplicationStatus;
    await staffTransition(a, appId, to, String(f.get("note") ?? "").slice(0, 300));
    return "Status updated.";
  });
}

export async function assignAction(appId: string, _: AdminState, f: FormData) {
  return run(`/admin/applications/${appId}`, async (a) => {
    const v = String(f.get("assignee") ?? "");
    await assignApplication(a, appId, v || null);
    return v ? "Assigned." : "Unassigned.";
  });
}

export async function noteAction(appId: string, _: AdminState, f: FormData) {
  return run(`/admin/applications/${appId}`, async (a) => {
    await addNote(a, appId, String(f.get("body") ?? ""));
    return "Note added.";
  });
}

export async function requestInfoAction(appId: string, _: AdminState, f: FormData) {
  return run(`/admin/applications/${appId}`, async (a) => {
    const title = String(f.get("title") ?? "").trim();
    if (title.length < 3) throw new AppError("Say what's needed", "validation");
    const doc = String(f.get("docType") ?? "");
    await requestInformation(a, appId, title, String(f.get("detail") ?? ""), DOC_TYPES[doc] ? doc : null);
    return "Request sent to the customer.";
  });
}

export async function reviewDocAction(appId: string, docId: string, _: AdminState, f: FormData) {
  return run(`/admin/applications/${appId}`, async (a) => {
    const decision = f.get("decision") === "accepted" ? "accepted" : "rejected";
    await reviewDocument(a, docId, decision, String(f.get("note") ?? ""));
    return decision === "accepted" ? "Document accepted." : "Document rejected; customer asked to re-upload.";
  });
}

export async function submitToLenderAction(appId: string) {
  return run(`/admin/applications/${appId}`, async (a) => {
    const r = await submitToLender(a, appId);
    return `Sent${r.sandbox ? " to the sandbox lender" : ""}. Lender reference ${r.externalReference ?? "pending"}.`;
  });
}

export async function simulateAction(appId: string, _: AdminState, f: FormData) {
  return run(`/admin/applications/${appId}`, async (a) => {
    const s = z.enum(["under_review", "info_required", "sanctioned", "rejected", "disbursed"]).parse(f.get("lenderStatus"));
    const res = await simulateSandboxEvent(a, appId, s, String(f.get("message") ?? "") || undefined);
    if (!res.body.ok) throw new AppError(`Webhook not applied: ${res.body.error ?? res.status}`, "validation");
    return "Sandbox event delivered through the signed webhook path.";
  });
}

const rateSchema = z.object({
  rateMin: z.coerce.number().positive().max(30),
  rateMax: z.coerce.number().positive().max(30),
  effectiveFrom: z.iso.date(),
  sourceUrl: z.string().trim().max(500),
  verifiedOn: z.union([z.literal(""), z.iso.date()]),
  note: z.string().trim().max(300),
  dataStatus: z.enum(["illustrative", "unverified", "verified"]),
});

export async function rateAction(productId: string, _: AdminState, f: FormData) {
  return run("/admin/lenders", async (a) => {
    const parsed = rateSchema.safeParse(Object.fromEntries(f));
    if (!parsed.success) throw new AppError(parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "), "validation");
    if (parsed.data.rateMax < parsed.data.rateMin) throw new AppError("Maximum rate must be at least the minimum", "validation");
    await addRateRecord(a, productId, parsed.data);
    return "Rate record added.";
  });
}

export async function publishAction(productId: string, publish: boolean) {
  await run("/admin/lenders", (a) => setProductPublished(a, productId, publish));
}

export async function lowScoreAction(productId: string, value: boolean) {
  await run("/admin/lenders", (a) => setProductLowScore(a, productId, value));
}

export async function partnerAction(partnerId: string, _: AdminState, f: FormData) {
  return run("/admin/lenders", async (a) => {
    const auth = z.enum(["not_authorized", "in_discussion", "authorized"]).parse(f.get("authorization"));
    await updatePartnerStatus(a, partnerId, auth, f.get("displayAllowed") === "on");
  });
}

export async function ticketReplyStaffAction(ticketId: string, _: AdminState, f: FormData) {
  return run(`/admin/tickets/${ticketId}`, async (a) => {
    const status = z.enum(["open", "in_progress", "waiting_on_customer", "resolved", "closed"]).parse(f.get("status"));
    await staffReplyTicket(a, ticketId, String(f.get("body") ?? ""), f.get("internal") === "on", status);
    return "Updated.";
  });
}

export async function grantRoleAction(_: AdminState, f: FormData) {
  return run("/admin/users", async (a) => {
    const phone = normalizeIndianMobile(String(f.get("phone") ?? ""));
    if (!phone) throw new AppError("Enter a valid mobile number", "validation");
    const role = z.enum(STAFF_ROLES).parse(f.get("role"));
    await grantRole(a, phone, role);
    return "Role granted.";
  });
}

export async function revokeRoleAction(userId: string, role: string) {
  await run("/admin/users", (a) => revokeRole(a, userId, role));
}

export async function completeDeletionAction(requestId: string) {
  await run("/admin/users", (a) => completeAccountDeletion(a, requestId));
}
