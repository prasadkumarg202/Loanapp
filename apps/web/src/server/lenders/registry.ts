import "server-only";
import { sandboxAdapter } from "./sandbox";
import type { LenderAdapter } from "./types";

/**
 * Real lender adapters are registered here only after the partner has signed
 * an agreement and issued production credentials and API documentation.
 * Until then a partner's adapter_key stays null and it cannot receive submissions.
 */
const adapters: Record<string, LenderAdapter> = {
  [sandboxAdapter.key]: sandboxAdapter,
};

export function getAdapter(key: string | null | undefined): LenderAdapter | null {
  return key ? (adapters[key] ?? null) : null;
}

export const registeredAdapters = () => Object.values(adapters);
