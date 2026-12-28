import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { setConnectionStringResolver } from "@loanapp/db";

/**
 * The Cloudflare bindings this app uses (see wrangler.jsonc). Everything is
 * optional so the same code runs under plain Node (dev, tests, a VM) where
 * DATABASE_URL and the local storage driver are used instead.
 */
export interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
}
export interface R2BucketLike {
  head(key: string): Promise<unknown | null>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
}
export interface PlatformBindings {
  HYPERDRIVE?: { connectionString: string };
  DOCUMENTS?: R2BucketLike;
}

/** Bindings of the current request on Cloudflare, or null when running on Node. */
export function bindings(): PlatformBindings | null {
  try {
    return getCloudflareContext().env as PlatformBindings;
  } catch {
    return null;
  }
}

// On Cloudflare the database is reached through Hyperdrive; elsewhere the
// db package falls back to DATABASE_URL.
setConnectionStringResolver(() => bindings()?.HYPERDRIVE?.connectionString);
