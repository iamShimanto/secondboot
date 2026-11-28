import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1),
  TEST_DATABASE_URL: z.string().optional(),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  APP_URL: z.string().default("http://localhost:3000"),
  BACKEND_PORT: z.coerce.number().int().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.string().default("info"),
  SESSION_SECRET: z.string().min(16),
  CSRF_SECRET: z.string().min(16),
  MFA_ENCRYPTION_KEY: z.string().min(16),
  STORAGE_ADAPTER: z.enum(["local", "s3"]).default("local"),
  S3_ENDPOINT: z.string().optional(),
  S3_BUCKET: z.string().default("secondboot"),
  S3_REGION: z.string().default("auto"),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  PAYMENT_ADAPTER: z.enum(["local", "sslcommerz"]).default("local"),
  SSLCOMMERZ_STORE_ID: z.string().optional(),
  SSLCOMMERZ_STORE_PASSWORD: z.string().optional(),
  SSLCOMMERZ_SANDBOX: z.enum(["true", "false"]).transform((v) => v === "true").default(true),
  COURIER_ADAPTER: z.enum(["manual", "local"]).default("manual"),
  COURIER_API_KEY: z.string().optional(),
  EMAIL_ADAPTER: z.enum(["local", "smtp"]).default("local"),
  SMTP_URL: z.string().optional(),
  SMS_ADAPTER: z.enum(["local"]).default("local"),
  SMS_API_KEY: z.string().optional(),
  BOOTSTRAP_OWNER_EMAIL: z.string().email().optional(),
  BOOTSTRAP_OWNER_PASSWORD: z.string().optional(),
  UPLOAD_DIR: z.string().default("uploads"),
  // Shared secret for server-to-server calls (Next.js server fetches):
  // requests carrying `X-Internal-Token: <this value>` bypass the global
  // rate limiter (see docs/SECURITY.md). Optional in dev (no bypass when
  // unset); REQUIRED in production — set a long random value
  // (openssl rand -hex 32). Never commit a real value.
  INTERNAL_API_TOKEN: z.string().min(16).optional(),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    // Fail fast in production; in dev/test give a clear error too (no silent defaults for secrets).
    throw new Error(`Invalid environment configuration: ${issues}`);
  }
  if (parsed.data.NODE_ENV === "production") {
    for (const [k, v] of Object.entries(parsed.data)) {
      if (typeof v === "string" && v.includes("dev-only") && (k.includes("SECRET") || k.includes("KEY") || k.includes("PASSWORD"))) {
        throw new Error(`Production env ${k} still holds a dev-only placeholder value`);
      }
    }
  }
  return parsed.data;
}

export const env: Env = loadEnv();
