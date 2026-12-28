/** Test database settings. Override with TEST_DATABASE_URL / TEST_DATABASE_OWNER_URL. */
export const TEST_ENV = {
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://loanapp_app:devapp@localhost:5432/loanapp_test",
  DATABASE_OWNER_URL: process.env.TEST_DATABASE_OWNER_URL ?? "postgres://loanapp_owner:devowner@localhost:5432/loanapp_test",
  APP_SECRET: "test-secret-0123456789abcdef0123456789abcdef",
  OTP_DEV_ECHO: "true",
  NOTIFICATIONS_MODE: "mock",
  STORAGE_LOCAL_DIR: "./.test-storage",
  SANDBOX_LENDER_WEBHOOK_SECRET: "sandbox-webhook-secret-for-tests",
  DB_MODE: process.env.DB_MODE ?? "standard",
  DB_SCHEMA: process.env.DB_SCHEMA ?? "public",
};
