import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, resolve, sep } from "node:path";
import { env } from "../env";
import { bindings, type R2BucketLike } from "../platform";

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

/**
 * Cloudflare R2 through the DOCUMENTS binding (a private bucket: no public
 * access, no r2.dev URL). Reads still go through the signed, audited route.
 */
class R2PrivateStorage implements ObjectStorage {
  private bucket(): R2BucketLike {
    const b = bindings()?.DOCUMENTS;
    if (!b) throw new Error("STORAGE_DRIVER=r2 but the DOCUMENTS R2 binding is missing (see wrangler.jsonc)");
    return b;
  }
  private check(key: string) {
    if (!KEY_RE.test(key) || key.includes("..")) throw new Error("Invalid storage key");
    return key;
  }
  async put(key: string, bytes: Buffer, contentType: string) {
    const b = this.bucket();
    // Keys are random; refuse to overwrite, matching the local driver's "wx".
    if (await b.head(this.check(key))) throw new Error("Storage key already exists");
    await b.put(key, new Uint8Array(bytes), { httpMetadata: { contentType } });
  }
  async get(key: string) {
    const obj = await this.bucket().get(this.check(key));
    if (!obj) throw Object.assign(new Error("Object not found"), { code: "ENOENT" });
    return Buffer.from(await obj.arrayBuffer());
  }
  async delete(key: string) {
    await this.bucket().delete(this.check(key));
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
