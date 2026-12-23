import { afterAll } from "vitest";
import { TEST_ENV } from "./env";

Object.assign(process.env, TEST_ENV, { NODE_ENV: "test" });

afterAll(async () => {
  const { closePool } = await import("@loanapp/db");
  await closePool();
});
