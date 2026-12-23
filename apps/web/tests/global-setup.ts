import { rmSync } from "node:fs";
import { migrate, resetDatabase, seed } from "@loanapp/db";
import { TEST_ENV } from "./env";

export default async function setup() {
  if (!/loanapp_test|_test\b|test/.test(TEST_ENV.DATABASE_OWNER_URL)) throw new Error("Refusing to reset a non-test database");
  await resetDatabase(TEST_ENV.DATABASE_OWNER_URL);
  await migrate(TEST_ENV.DATABASE_OWNER_URL, () => undefined);
  await seed(TEST_ENV.DATABASE_OWNER_URL, () => undefined);
  rmSync(TEST_ENV.STORAGE_LOCAL_DIR, { recursive: true, force: true });
}
