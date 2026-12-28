import "server-only";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** Optional on Cloudflare, where the HYPERDRIVE binding supplies the connection. */
  DATABASE_URL: z.string().min(1).optional(),
  /** Secret for HMAC: session-independent signing of file URLs, OTP hashing, IP hashing. */
  APP_SECRET: z.string().min(32, "APP_SECRET must be at least 32 characters"),
  STORAGE_DRIVER: z.enum(["local", "r2", "s3"]).default("local"),
  STORAGE_LOCAL_DIR: z.string().default("./storage-data"),
  CLAMAV_HOST: z.string().optional(),
  CLAMAV_PORT: z.coerce.number().default(3310),
  NOTIFICATIONS_MODE: z.enum(["mock", "live"]).default("mock"),
  SMS_PROVIDER: z.enum(["none", "twilio"]).default("none"),
  TWILIO_ACCOUNT_SID: z.string().optional(),
  TWILIO_AUTH_TOKEN: z.string().optional(),
  TWILIO_FROM: z.string().optional(),
  EMAIL_PROVIDER: z.enum(["none", "resend"]).default("none"),
  RESEND_API_KEY: z.string().optional(),
  EMAIL_FROM: z.string().optional(),
  /** Show the OTP on screen. Development only; refused in production. */
  OTP_DEV_ECHO: z.enum(["true", "false"]).default("false"),
  /** Bearer secret for POST /api/jobs/run (the Cloudflare cron calls it). Unset = endpoint disabled. */
  /** Google sign-in (OAuth client from Google Cloud Console). Both must be set to show the button. */
  GOOGLE_CLIENT_ID: z.string().optional(),
  GOOGLE_CLIENT_SECRET: z.string().optional(),
  /** Mobile numbers that get the super administrator role when they sign in (comma-separated). */
  ADMIN_PHONES: z.string().optional(),
  JOBS_SECRET: z.string().min(32, "JOBS_SECRET must be at least 32 characters").optional(),
  SANDBOX_LENDER_WEBHOOK_SECRET: z.string().min(16).default("sandbox-webhook-secret-dev-only"),
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;

export function env(): Env {
  if (cached) return cached;
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment — ${issues}`);
  }
  if (parsed.data.NODE_ENV === "production" && parsed.data.OTP_DEV_ECHO === "true") {
    throw new Error("OTP_DEV_ECHO must not be enabled in production");
  }
  cached = parsed.data;
  return cached;
}

export const isDevEcho = () => env().NODE_ENV !== "production" && env().OTP_DEV_ECHO === "true";
