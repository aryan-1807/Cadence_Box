import dotenv from "dotenv";
import path from "path";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });
dotenv.config({ path: path.resolve(process.cwd(), "../.env") });

const DEV_DEFAULT_JWT_SECRET = "cadencebox_local_dev_jwt_secret_change_me";
const DEV_DEFAULT_ENCRYPTION_KEY = "cadencebox_local_dev_encryption_key_32";

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(4000),
    BACKEND_URL: z.string().url().default("http://localhost:4000"),
    FRONTEND_URL: z.string().url().default("http://localhost:3000"),
    DATABASE_URL: z
      .string()
      .min(1)
      .default("postgresql://cadence:cadence_dev_pass@localhost:5432/cadencebox?schema=public"),
    REDIS_URL: z.string().min(1).default("redis://localhost:6379"),
    ELASTICSEARCH_URL: z
      .string()
      .optional()
      .transform((v) => {
        if (v !== undefined) return v.trim();
        return process.env.NODE_ENV === "production" ? "" : "http://localhost:9200";
      })
      .refine((v) => v === "" || z.string().url().safeParse(v).success, {
        message: "ELASTICSEARCH_URL must be a valid URL or empty",
      }),
    ELASTICSEARCH_INDEX: z.string().min(1).default("cadence_messages"),
    JWT_SECRET: z.string().min(16).default(DEV_DEFAULT_JWT_SECRET),
    ENCRYPTION_KEY: z.string().min(16).default(DEV_DEFAULT_ENCRYPTION_KEY),
    GOOGLE_CLIENT_ID: z.string().optional().default(""),
    GOOGLE_CLIENT_SECRET: z.string().optional().default(""),
    GOOGLE_REDIRECT_URI: z
      .string()
      .url()
      .default("http://localhost:4000/api/auth/google/callback"),
    SLACK_CLIENT_ID: z.string().optional().default(""),
    SLACK_CLIENT_SECRET: z.string().optional().default(""),
    SLACK_REDIRECT_URI: z
      .string()
      .url()
      .default("http://localhost:4000/api/slack/callback"),
    QUEUE_NAME: z.string().min(1).default("outbound-dispatch"),
    WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(50).default(5),
    MIN_SEND_DELAY_MS: z.coerce.number().int().min(500).default(2000),
    MAX_EMAILS_PER_HOUR_PER_SENDER: z.coerce.number().int().min(1).default(200),
    GLOBAL_MAX_EMAILS_PER_HOUR: z.coerce.number().int().min(1).default(1000),
    UPLOAD_DIR: z.string().min(1).default("./uploads"),
    RUN_EMBEDDED_WORKER: z
      .string()
      .optional()
      .default("true")
      .transform((v) => v !== "false"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV !== "production") return;

    if (data.JWT_SECRET === DEV_DEFAULT_JWT_SECRET) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["JWT_SECRET"],
        message: "JWT_SECRET must be explicitly configured in production",
      });
    }
    if (data.ENCRYPTION_KEY === DEV_DEFAULT_ENCRYPTION_KEY) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ENCRYPTION_KEY"],
        message: "ENCRYPTION_KEY must be explicitly configured in production",
      });
    }
  });

const parsed = envSchema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
