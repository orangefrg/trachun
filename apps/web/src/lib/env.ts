import { z } from "zod";

/** Insecure dev-only default; matches `.env.example`. Production must set `TOKEN_ENCRYPTION_KEY`. */
const DEV_TOKEN_ENCRYPTION_KEY = "0000000000000000000000000000000000000000000000000000000000000000";

const schema = z.object({
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  AWS_REGION: z.string().default("us-east-1"),
  DYNAMODB_ENDPOINT: z.string().optional(),
  DYNAMODB_TABLE_PREFIX: z.string().default("trachun_"),
  TOKEN_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "Must be 64 hex chars (32 bytes)"),
  ZENMONEY_CONSUMER_KEY: z.string().optional(),
  ZENMONEY_CONSUMER_SECRET: z.string().optional(),
  ZENMONEY_REDIRECT_URI: z.string().url().optional(),
  ZENMONEY_API_BASE: z.string().url().optional(),
  /** When true, log Zenmoney HTTP requests/responses to stdout (pretty JSON). */
  ZENMONEY_DEBUG_HTTP: z
    .string()
    .optional()
    .transform((v) => v === "1" || v === "true" || v === "yes"),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().default("gpt-4o-mini"),
  QR_SERVICE_URL: z.string().url().optional(),
  QR_SERVICE_SECRET: z.string().optional(),
  TELEGRAM_BOT_TOKEN: z.string().optional(),
  TELEGRAM_WEBHOOK_SECRET: z.string().min(1).optional(),
  RECEIPT_USE_PLAYWRIGHT: z
    .string()
    .optional()
    .transform((v) => v === "1" || v === "true"),
});

export type Env = z.infer<typeof schema>;

let cached: Env | null = null;

export function getEnv(): Env {
  if (cached) return cached;
  const tokenKey =
    process.env.TOKEN_ENCRYPTION_KEY ??
    (process.env.NODE_ENV === "production" ? undefined : DEV_TOKEN_ENCRYPTION_KEY);
  cached = schema.parse({
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL,
    AWS_REGION: process.env.AWS_REGION,
    DYNAMODB_ENDPOINT: process.env.DYNAMODB_ENDPOINT,
    DYNAMODB_TABLE_PREFIX: process.env.DYNAMODB_TABLE_PREFIX,
    TOKEN_ENCRYPTION_KEY: tokenKey,
    ZENMONEY_CONSUMER_KEY: process.env.ZENMONEY_CONSUMER_KEY,
    ZENMONEY_CONSUMER_SECRET: process.env.ZENMONEY_CONSUMER_SECRET,
    ZENMONEY_REDIRECT_URI: process.env.ZENMONEY_REDIRECT_URI,
    ZENMONEY_API_BASE: process.env.ZENMONEY_API_BASE,
    ZENMONEY_DEBUG_HTTP: process.env.ZENMONEY_DEBUG_HTTP,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    OPENAI_MODEL: process.env.OPENAI_MODEL,
    QR_SERVICE_URL: process.env.QR_SERVICE_URL,
    QR_SERVICE_SECRET: process.env.QR_SERVICE_SECRET,
    TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN,
    TELEGRAM_WEBHOOK_SECRET: process.env.TELEGRAM_WEBHOOK_SECRET,
    RECEIPT_USE_PLAYWRIGHT: process.env.RECEIPT_USE_PLAYWRIGHT,
  });
  return cached;
}

export function tableName(): string {
  return `${getEnv().DYNAMODB_TABLE_PREFIX}main`;
}

export function requireZenmoneyEnv() {
  const e = getEnv();
  if (!e.ZENMONEY_CONSUMER_KEY || !e.ZENMONEY_CONSUMER_SECRET) {
    throw new Error("Zenmoney OAuth is not configured");
  }
  const redirectUri =
    e.ZENMONEY_REDIRECT_URI ?? `${e.NEXT_PUBLIC_APP_URL}/api/zenmoney/oauth/callback`;
  return {
    consumerKey: e.ZENMONEY_CONSUMER_KEY,
    consumerSecret: e.ZENMONEY_CONSUMER_SECRET,
    redirectUri,
  };
}
