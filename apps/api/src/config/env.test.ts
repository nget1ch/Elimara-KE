import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { loadEnvironment, parseEnvironment, resolveEnvironmentFiles } from "./env.js";

const validEnvironment = {
  DATABASE_URL: "postgresql://user:password@localhost:5432/elimara",
  DIRECT_URL: "postgresql://user:password@localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
};

describe("parseEnvironment", () => {
  it("parses safe defaults and an explicit CORS allowlist", () => {
    expect(
      parseEnvironment({
        ...validEnvironment,
        CORS_ORIGINS: "http://localhost:5173,https://school.example",
      }),
    ).toMatchObject({
      NODE_ENV: "development",
      PORT: 3000,
      CORS_ORIGINS: ["http://localhost:5173", "https://school.example"],
    });
  });

  it("rejects missing database configuration", () => {
    expect(() => parseEnvironment({})).toThrow();
  });

  it("does not require migration credentials at runtime", () => {
    expect(
      parseEnvironment({
        DATABASE_URL: validEnvironment.DATABASE_URL,
        RATE_LIMIT_HMAC_KEY: validEnvironment.RATE_LIMIT_HMAC_KEY,
        PLATFORM_MFA_ENCRYPTION_KEY: validEnvironment.PLATFORM_MFA_ENCRYPTION_KEY,
      }).DIRECT_URL,
    ).toBeUndefined();
  });

  it("rejects non-PostgreSQL URLs", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        DATABASE_URL: "https://example.com",
      }),
    ).toThrow();
  });

  it("rejects CORS URLs that include a path", () => {
    expect(() =>
      parseEnvironment({
        ...validEnvironment,
        CORS_ORIGINS: "https://school.example/path",
      }),
    ).toThrow();
  });
});

describe("resolveEnvironmentFiles and loadEnvironment", () => {
  // Hermetic: a throwaway workspace layout with comment-only .env files, so the result does not
  // depend on a developer's own .env (CI has none) and no real values are ever read.
  function temporaryWorkspace(withEnvFiles: boolean) {
    const root = mkdtempSync(join(tmpdir(), "elimara-env-test-"));
    const apiRoot = join(root, "apps", "api");
    for (const dir of ["src/config", "dist/config"])
      mkdirSync(join(apiRoot, dir), { recursive: true });
    const elsewhere = join(root, "elsewhere");
    mkdirSync(elsewhere);
    if (withEnvFiles) {
      writeFileSync(join(root, ".env"), "# test-only placeholder\n");
      writeFileSync(join(apiRoot, ".env"), "# test-only placeholder\n");
    }
    return { root, apiRoot, elsewhere };
  }

  it("resolves existing .env files independent of the current working directory", () => {
    const { root, apiRoot, elsewhere } = temporaryWorkspace(true);
    try {
      const expected = [resolve(root, ".env"), resolve(apiRoot, ".env")];
      expect(resolveEnvironmentFiles(join(apiRoot, "src/config"), elsewhere)).toEqual(expected);
      expect(resolveEnvironmentFiles(join(apiRoot, "dist/config"), elsewhere)).toEqual(expected);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("returns no files, without failing, when no .env file exists (as in CI)", () => {
    const { root, apiRoot, elsewhere } = temporaryWorkspace(false);
    try {
      expect(resolveEnvironmentFiles(join(apiRoot, "src/config"), elsewhere)).toEqual([]);
      expect(loadEnvironment(join(apiRoot, "src/config"), elsewhere)).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  it("supports running from both workspace root and apps/api directory", () => {
    const srcDir = resolve(process.cwd(), "src");
    const workspaceRoot = resolve(process.cwd(), "../..");
    const packageRoot = resolve(process.cwd());

    const fromRoot = resolveEnvironmentFiles(srcDir, workspaceRoot);
    const fromPackage = resolveEnvironmentFiles(srcDir, packageRoot);

    expect(fromRoot).toEqual(fromPackage);
  });

  it("loads environment files safely without throwing", () => {
    const loaded = loadEnvironment();
    expect(Array.isArray(loaded)).toBe(true);
  });
});
