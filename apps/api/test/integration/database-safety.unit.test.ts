import { describe, expect, it } from "vitest";
import {
  assertSafeIntegrationDatabase,
  type IntegrationDatabaseEnvironment,
  UnsafeIntegrationDatabaseError,
} from "./database-safety.js";

// Placeholder credentials only; no connection is ever attempted by these tests.
const localUrl = "postgresql://tester:placeholder@127.0.0.1:54329/elimara_test";

function environment(
  overrides: Record<string, string | undefined> = {},
): IntegrationDatabaseEnvironment {
  return {
    ELIMARA_INTEGRATION_DB: "disposable",
    NODE_ENV: "test",
    DATABASE_URL: localUrl,
    DIRECT_URL: localUrl,
    ...overrides,
  };
}

function urls(url: string) {
  return { DATABASE_URL: url, DIRECT_URL: url };
}

function expectRejected(overrides: Record<string, string | undefined>) {
  expect(() => assertSafeIntegrationDatabase(environment(overrides))).toThrow(
    UnsafeIntegrationDatabaseError,
  );
}

describe("integration database safety guard", () => {
  it("accepts a confirmed local disposable database and returns DATABASE_URL", () => {
    expect(assertSafeIntegrationDatabase(environment())).toBe(localUrl);
  });

  it.each([
    "postgresql://u:p@localhost:5432/elimara_test",
    "postgresql://u:p@127.0.0.1/elimara_ci",
    "postgresql://u:p@[::1]:54329/elimara_test_m5",
    "postgres://u:p@localhost/elimara_test?schema=public&connection_limit=1",
  ])("accepts approved local target %s", (url) => {
    expect(assertSafeIntegrationDatabase(environment(urls(url)))).toBe(url);
  });

  it.each([undefined, "", "true", "yes", "DISPOSABLE", " disposable"])(
    "requires explicit disposable confirmation (got %j)",
    (value) => {
      expectRejected({ ELIMARA_INTEGRATION_DB: value });
    },
  );

  it.each(["production", "PRODUCTION", " production "])("rejects NODE_ENV=%j", (value) => {
    expectRejected({ NODE_ENV: value });
  });

  it.each(["DATABASE_URL", "DIRECT_URL"])("fails closed when %s is missing or blank", (name) => {
    expectRejected({ [name]: undefined });
    expectRejected({ [name]: "   " });
  });

  it.each(["not a url", "mysql://u:p@localhost/elimara_test", "postgresql://"])(
    "fails closed on a malformed or non-PostgreSQL URL %j",
    (url) => {
      expectRejected(urls(url));
    },
  );

  it.each([
    "postgresql://u:p@ep-example-123.us-east-2.aws.neon.tech/elimara_test",
    "postgresql://u:p@ep-example-pooler.c-7.us-east-2.aws.neon.tech/neondb",
    "postgresql://u:p@db.example.supabase.co/elimara_test",
    "postgresql://u:p@x.rds.amazonaws.com/elimara_test",
    "postgresql://u:p@x.postgres.database.azure.com/elimara_test",
    "postgresql://u:p@example.com/elimara_test",
    "postgresql://u:p@10.0.0.5/elimara_test",
    "postgresql://u:p@127.0.0.1.nip.io/elimara_test",
    "postgresql://u:p@localhost.example.com/elimara_test",
    "postgresql://u:p@prod-db/elimara_test",
  ])("rejects hosted or unapproved remote host %s", (url) => {
    expectRejected(urls(url));
  });

  it.each(["postgres", "db"])("allows container host %s only inside GitHub Actions CI", (host) => {
    const url = `postgresql://u:p@${host}:5432/elimara_test`;
    expectRejected(urls(url));
    expectRejected({ ...urls(url), CI: "true" });
    expectRejected({ ...urls(url), GITHUB_ACTIONS: "true" });
    expect(
      assertSafeIntegrationDatabase(
        environment({ ...urls(url), CI: "true", GITHUB_ACTIONS: "true" }),
      ),
    ).toBe(url);
  });

  it.each([
    "neondb",
    "postgres",
    "elimara",
    "contest",
    "financial",
    "elimara_test2",
    "elimara_tests",
    "my_elimara_test",
    "elimara_test-copy",
    "Elimara_Test",
    "elimara_test/extra",
    "elimara_%74est",
    "",
  ])("rejects database name %j that does not exactly match the approved pattern", (name) => {
    expectRejected(urls(`postgresql://u:p@localhost:5432/${name}`));
  });

  it.each([
    "postgresql://u:p@localhost/neondb?schema=test",
    "postgresql://u:p@localhost/elimara_test?schema=elimara_test_other",
    "postgresql://u:p@localhost/elimara_test?host=ep-example.aws.neon.tech",
    "postgresql://u:p@localhost/elimara_test?hostaddr=10.0.0.5",
    "postgresql://u:p@localhost/elimara_test?dbname=neondb",
    "postgresql://u:p@localhost/elimara_test?options=-c%20search_path%3Dother",
    "postgresql://u:p@localhost/elimara_test?service=production",
    "postgresql://u:p@localhost/elimara_test?HOST=example.com",
    "postgresql://u:p@localhost/elimara_test?sslmode=disable&sslmode=require",
    "postgresql://u:p@localhost/elimara_test#fragment",
  ])("prevents URL parameters from bypassing target validation: %s", (url) => {
    expectRejected(urls(url));
  });

  it("rejects a remote DIRECT_URL even when DATABASE_URL is local", () => {
    expectRejected({ DIRECT_URL: "postgresql://u:p@ep-example.aws.neon.tech/elimara_test" });
  });

  it.each([
    ["host", "postgresql://u:p@localhost:54329/elimara_test"],
    ["port", "postgresql://u:p@127.0.0.1:5432/elimara_test"],
    ["database", "postgresql://u:p@127.0.0.1:54329/elimara_ci"],
  ])("requires DATABASE_URL and DIRECT_URL to share the same %s", (_field, directUrl) => {
    expectRejected({ DIRECT_URL: directUrl });
  });

  it("allows different roles on the same approved target", () => {
    expect(
      assertSafeIntegrationDatabase(
        environment({
          DATABASE_URL: "postgresql://elimara_app:placeholder@127.0.0.1:54329/elimara_test",
          DIRECT_URL: "postgresql://elimara_migrator:placeholder@127.0.0.1:54329/elimara_test",
        }),
      ),
    ).toBe("postgresql://elimara_app:placeholder@127.0.0.1:54329/elimara_test");
  });

  it("never includes credentials in error messages", () => {
    const secret = "s3cr3t-placeholder-value";
    const attempts = [
      `postgresql://user:${secret}@ep-example.aws.neon.tech/elimara_test`,
      `postgresql://user:${secret}@localhost/neondb`,
      `postgresql://user:${secret}@localhost/elimara_test?host=example.com`,
    ];
    for (const url of attempts) {
      let message = "";
      try {
        assertSafeIntegrationDatabase(environment(urls(url)));
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).toContain("FATAL SAFETY VIOLATION");
      expect(message).not.toContain(secret);
    }
  });
});
