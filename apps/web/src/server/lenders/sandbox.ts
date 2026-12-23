import "server-only";
import { createHmac } from "node:crypto";
import { safeEqual, sha256 } from "../crypto";
import { env } from "../env";
import { LenderError, type LenderAdapter, type LenderStatusEvent } from "./types";

/**
 * SANDBOX lender. Every response is simulated and labelled as such; it never
 * represents a real institution's decision. It exists so the submission,
 * idempotency, webhook and status-mapping paths can be exercised end to end.
 */

const SIG_HEADER = "x-sandbox-signature";
const TS_HEADER = "x-sandbox-timestamp";
const MAX_SKEW_SECONDS = 300;

export function signSandboxWebhook(body: string, timestamp = Math.floor(Date.now() / 1000)): Record<string, string> {
  const sig = createHmac("sha256", env().SANDBOX_LENDER_WEBHOOK_SECRET).update(`${timestamp}.${body}`).digest("hex");
  return { [SIG_HEADER]: `v1=${sig}`, [TS_HEADER]: String(timestamp), "content-type": "application/json" };
}

export const sandboxAdapter: LenderAdapter = {
  key: "sandbox",
  isSandbox: true,

  async submitApplication(payload, ctx) {
    if (!ctx.idempotencyKey) throw new LenderError("Idempotency key required", "validation", false);
    if (payload.requestedAmount <= 0) throw new LenderError("Invalid amount", "validation", false);
    // Deterministic reference: the same idempotency key always yields the same result.
    return {
      accepted: true,
      externalReference: `SBX-${sha256(ctx.idempotencyKey).slice(0, 10).toUpperCase()}`,
      message: "Sandbox: application received (simulated).",
    };
  },

  async getStatus() {
    return null; // The sandbox pushes updates by webhook only.
  },

  async submitDocument() {
    return { accepted: true };
  },

  parseWebhook(rawBody, headers): LenderStatusEvent {
    const ts = Number(headers.get(TS_HEADER));
    const sig = headers.get(SIG_HEADER) ?? "";
    if (!Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > MAX_SKEW_SECONDS) {
      throw new LenderError("Webhook timestamp outside allowed window", "auth", false);
    }
    const expected = createHmac("sha256", env().SANDBOX_LENDER_WEBHOOK_SECRET).update(`${ts}.${rawBody}`).digest("hex");
    if (!safeEqual(sig, `v1=${expected}`)) throw new LenderError("Invalid webhook signature", "auth", false);
    const body = JSON.parse(rawBody) as Partial<LenderStatusEvent>;
    if (!body.externalEventId || !body.externalReference || !body.lenderStatus || !body.occurredAt) {
      throw new LenderError("Malformed webhook payload", "validation", false);
    }
    return {
      externalEventId: String(body.externalEventId),
      externalReference: String(body.externalReference),
      lenderStatus: String(body.lenderStatus),
      message: body.message ? String(body.message).slice(0, 500) : null,
      occurredAt: String(body.occurredAt),
    };
  },

  async healthCheck() {
    return { ok: true, latencyMs: 0, detail: "Sandbox adapter (simulated, always healthy)" };
  },
};
