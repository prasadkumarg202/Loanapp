import "server-only";
import type { Tx } from "@loanapp/db";

export interface AuditEntry {
  actorUserId: string | null;
  actorRoles?: string[];
  action: string;
  entityType: string;
  entityId?: string | null;
  applicationId?: string | null;
  /** Keep this free of document contents, tokens, OTPs and ID numbers. */
  metadata?: Record<string, unknown>;
  correlationId?: string;
}

const FORBIDDEN_KEYS = /otp|code|token|password|secret|pan|aadhaar|account_?number/i;

function scrub(meta: Record<string, unknown> = {}): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) out[k] = FORBIDDEN_KEYS.test(k) ? "[redacted]" : v;
  return out;
}

export async function audit(tx: Tx, e: AuditEntry): Promise<void> {
  await tx.query(
    `insert into audit_logs (actor_user_id, actor_roles, action, entity_type, entity_id, application_id, metadata, correlation_id)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      e.actorUserId,
      e.actorRoles ?? [],
      e.action,
      e.entityType,
      e.entityId ?? null,
      e.applicationId ?? null,
      JSON.stringify(scrub(e.metadata)),
      e.correlationId ?? null,
    ],
  );
}
