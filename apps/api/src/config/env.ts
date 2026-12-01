import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { z } from "zod";

const postgresUrl = z
  .url()
  .refine((value) => value.startsWith("postgres://") || value.startsWith("postgresql://"), {
    message: "Must be a PostgreSQL connection URL",
  });

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  SESSION_COOKIE_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .default("elimara_session"),
  CSRF_COOKIE_NAME: z
    .string()
    .regex(/^[A-Za-z0-9_-]{1,64}$/)
    .default("elimara_csrf"),
  SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(12),
  COOKIE_SAME_SITE: z
    .string()
    .default("lax")
    .transform((value) => value.toLowerCase())
    .pipe(z.enum(["strict", "lax", "none"])),
  COOKIE_DOMAIN: z
    .string()
    .transform((value) => (value.trim() === "" ? undefined : value.trim()))
    .optional(),
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0),
  RATE_LIMIT_HMAC_KEY: z.string().min(32),
  PLATFORM_MFA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-fA-F]{64}$/),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  CORS_ORIGINS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((origin) => origin.trim().replace(/\/+$/, ""))
        .filter((origin) => origin.length > 0),
    )
    .pipe(
      z.array(
        z.string().refine((value) => {
          try {
            const url = new URL(value);
            return (
              (url.protocol === "http:" || url.protocol === "https:") &&
              url.origin === value &&
              (url.pathname === "/" || url.pathname === "") &&
              url.search === "" &&
              url.hash === ""
            );
          } catch {
            return false;
          }
        }, "Each CORS origin must be an HTTP(S) origin without a path, query, or fragment"),
      ),
    ),
  DATABASE_READY_TIMEOUT_MS: z.coerce.number().int().min(10).max(30_000).default(2_000),
  DATABASE_URL: postgresUrl,
  DIRECT_URL: postgresUrl.optional(),
});

export type AppConfig = z.infer<typeof environmentSchema>;

export function parseEnvironment(environment: NodeJS.ProcessEnv): AppConfig {
  return environmentSchema.parse(environment);
}

export function resolveEnvironmentFiles(
  currentModuleDir: string = dirname(fileURLToPath(import.meta.url)),
  cwd: string = process.cwd(),
): string[] {
  const normalized = currentModuleDir.replace(/\\/g, "/");
  const parts = normalized.split("/");
  const apiIndex = parts.lastIndexOf("api");

  let packageRoot: string;
  let workspaceRoot: string;

  if (apiIndex !== -1 && apiIndex >= 2 && parts[apiIndex - 1] === "apps") {
    packageRoot = resolve(parts.slice(0, apiIndex + 1).join("/"));
    workspaceRoot = resolve(parts.slice(0, apiIndex - 1).join("/"));
  } else {
    packageRoot = resolve(currentModuleDir, "..");
    workspaceRoot = resolve(currentModuleDir, "../../..");
  }

  const candidates = [
    resolve(workspaceRoot, ".env"),
    resolve(packageRoot, ".env"),
    resolve(cwd, ".env"),
  ];

  const seen = new Set<string>();
  const result: string[] = [];
  for (const candidate of candidates) {
    const normalizedCandidate = resolve(candidate);
    const key = normalizedCandidate.toLowerCase();
    if (!seen.has(key) && existsSync(normalizedCandidate)) {
      seen.add(key);
      result.push(normalizedCandidate);
    }
  }
  return result;
}

export function loadEnvironment(currentModuleDir?: string, cwd?: string): string[] {
  const paths = resolveEnvironmentFiles(currentModuleDir, cwd);
  for (const path of paths) {
    dotenv.config({ path });
  }
  return paths;
}
