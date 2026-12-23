import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { env } from "../env";

/**
 * Private object storage. Nothing here is ever served from /public; every
 * read goes through an authorised, signed, audited route.
 */
export interface ObjectStorage {
  put(key: string, bytes: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

const KEY_RE = /^[a-z0-9][a-z0-9/_.-]{10,200}$/;

class LocalPrivateStorage implements ObjectStorage {
  private readonly root: string;
  constructor(dir: string) {
    this.root = resolve(dir);
  }
  private path(key: string) {
    if (!KEY_RE.test(key) || key.includes("..")) throw new Error("Invalid storage key");
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new Error("Storage key escapes root");
    return p;
  }
  async put(key: string, bytes: Buffer) {
    const p = this.path(key);
    await mkdir(dirname(p), { recursive: true, mode: 0o700 });
    await writeFile(p, bytes, { mode: 0o600, flag: "wx" });
  }
  async get(key: string) {
    return readFile(this.path(key));
  }
  async delete(key: string) {
    await rm(this.path(key), { force: true });
  }
}

/** Minimal shape of the Workers R2 binding we use. */
interface R2BucketLike {
  put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string }; onlyIf?: Headers }): Promise<unknown | null>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<void>;
}

/**
 * Cloudflare R2, through the private DOCUMENTS bucket binding. The bucket is
 * never made public: reads still go through the authorised, signed route.
 */
class R2PrivateStorage implements ObjectStorage {
  private bucket(): R2BucketLike {
    const b = (getCloudflareContext().env as unknown as { DOCUMENTS?: R2BucketLike }).DOCUMENTS;
    if (!b) throw new Error("STORAGE_DRIVER=r2 but no DOCUMENTS R2 binding is configured in wrangler.jsonc");
    return b;
  }
  private check(key: string) {
    if (!KEY_RE.test(key) || key.includes("..")) throw new Error("Invalid storage key");
  }
  async put(key: string, bytes: Buffer, contentType: string) {
    this.check(key);
    // Never overwrite an existing object, matching the local driver's "wx" flag.
    const res = await this.bucket().put(key, new Uint8Array(bytes), { httpMetadata: { contentType }, onlyIf: new Headers({ "If-None-Match": "*" }) });
    if (res === null) throw new Error("Storage object already exists");
  }
  async get(key: string) {
    this.check(key);
    const obj = await this.bucket().get(key);
    if (!obj) throw new Error("Storage object not found");
    return Buffer.from(await obj.arrayBuffer());
  }
  async delete(key: string) {
    this.check(key);
    await this.bucket().delete(key);
  }
}

class S3StorageNotConfigured implements ObjectStorage {
  private fail(): never {
    throw new Error(
      "STORAGE_DRIVER=s3 is selected but the S3/R2 adapter is not implemented yet. Use a private bucket with presigned URLs; see README > Storage.",
    );
  }
  async put(): Promise<void> {
    this.fail();
  }
  async get(): Promise<Buffer> {
    this.fail();
  }
  async delete(): Promise<void> {
    this.fail();
  }
}

let instance: ObjectStorage | null = null;
export function storage(): ObjectStorage {
  if (!instance) {
    const e = env();
    instance =
      e.STORAGE_DRIVER === "local"
        ? new LocalPrivateStorage(e.STORAGE_LOCAL_DIR)
        : e.STORAGE_DRIVER === "r2"
          ? new R2PrivateStorage()
          : new S3StorageNotConfigured();
  }
  return instance;
}
