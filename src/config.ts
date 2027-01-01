import { z } from "zod";

export interface StratoConfig {
  readonly email: string;
  readonly password: string;
  readonly imapHost: string;
  readonly imapPort: number;
  readonly timeoutMs: number;
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

const HOSTNAME_REGEX = /^[a-zA-Z0-9.-]+$/;

const envSchema = z.object({
  STRATO_EMAIL: z.string().trim().email(),
  STRATO_PASSWORD: z.string().min(1),
  STRATO_IMAP_HOST: z
    .string()
    .trim()
    .min(1)
    .max(253)
    .refine((value) => HOSTNAME_REGEX.test(value), "Invalid hostname")
    .default("imap.strato.de"),
  STRATO_IMAP_PORT: z.coerce.number().int().min(1).max(65_535).default(993),
  STRATO_IMAP_TIMEOUT_MS: z.coerce.number().int().min(1_000).max(120_000).default(15_000),
});

export function loadConfig(env: NodeJS.ProcessEnv = process.env): StratoConfig {
  const result = envSchema.safeParse({
    STRATO_EMAIL: env["STRATO_EMAIL"],
    STRATO_PASSWORD: env["STRATO_PASSWORD"],
    STRATO_IMAP_HOST: env["STRATO_IMAP_HOST"] || undefined,
    STRATO_IMAP_PORT: env["STRATO_IMAP_PORT"] || undefined,
    STRATO_IMAP_TIMEOUT_MS: env["STRATO_IMAP_TIMEOUT_MS"] || undefined,
  });

  if (!result.success) {
    // Only report failing variable names — never echo secret values.
    const fields = [...new Set(result.error.issues.map((issue) => String(issue.path[0] ?? "env")))];
    throw new ConfigError(
      `Invalid or missing Strato configuration for: ${fields.join(", ")}. ` +
        "Provide STRATO_EMAIL and STRATO_PASSWORD via environment variables.",
    );
  }

  return {
    email: result.data.STRATO_EMAIL,
    password: result.data.STRATO_PASSWORD,
    imapHost: result.data.STRATO_IMAP_HOST,
    imapPort: result.data.STRATO_IMAP_PORT,
    timeoutMs: result.data.STRATO_IMAP_TIMEOUT_MS,
  };
}
