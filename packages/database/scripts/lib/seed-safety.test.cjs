/**
 * Focused tests for the seed's database-target guard and env-file precedence.
 * Pure tests: no database connection is opened and seed.mjs is never executed.
 * Run with: node --test packages/database/scripts/lib/
 */
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { test } = require("node:test");
const {
  assertDisposableDatabaseTarget,
  UnsafeDatabaseTargetError,
} = require("./disposable-database-guard.cjs");
const { loadEnvFileWithoutOverride } = require("./env-file.cjs");

const secret = "Sup3r-Secret-Value";
const localUrl = `postgresql://elimara_migrator:${secret}@127.0.0.1:5433/elimara_test`;
const safe = { ELIMARA_INTEGRATION_DB: "disposable", DATABASE_URL: localUrl };

function refused(environment, pattern) {
  assert.throws(
    () => assertDisposableDatabaseTarget(environment),
    (error) => {
      assert.ok(error instanceof UnsafeDatabaseTargetError);
      assert.match(error.message, pattern);
      assert.ok(!error.message.includes(secret), "message must not contain credentials");
      for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
        const value = environment[name]?.trim();
        if (value) assert.ok(!error.message.includes(value), `message must not echo ${name}`);
      }
      return true;
    },
  );
}

test("refuses when the disposable marker is missing or wrong", () => {
  refused({ DATABASE_URL: localUrl }, /ELIMARA_INTEGRATION_DB=disposable/);
  refused({ ...safe, ELIMARA_INTEGRATION_DB: "true" }, /ELIMARA_INTEGRATION_DB=disposable/);
});

test("refuses when DATABASE_URL is missing, empty or unparseable", () => {
  refused({ ELIMARA_INTEGRATION_DB: "disposable" }, /DATABASE_URL must be set/);
  refused({ ...safe, DATABASE_URL: "  " }, /DATABASE_URL must be set/);
  refused({ ...safe, DATABASE_URL: "not a url" }, /not a valid PostgreSQL/);
  refused(
    { ...safe, DATABASE_URL: "mysql://u:p@127.0.0.1/elimara_test" },
    /postgresql:\/\/ scheme/,
  );
});

test("refuses hosted providers", () => {
  refused(
    {
      ...safe,
      DATABASE_URL: `postgresql://u:${secret}@ep-x-pooler.eu-central-1.aws.neon.tech/neondb`,
    },
    /hosted database provider/,
  );
  refused(
    { ...safe, DATABASE_URL: `postgresql://u:${secret}@db.abc.supabase.co:5432/elimara_test` },
    /hosted database provider/,
  );
});

test("refuses production, staging and unknown remote hosts", () => {
  refused(
    { ...safe, DATABASE_URL: "postgresql://u:p@prod-db.internal/elimara_test" },
    /production/,
  );
  refused(
    { ...safe, DATABASE_URL: "postgresql://u:p@staging.example.org/elimara_test" },
    /production/,
  );
  refused({ ...safe, DATABASE_URL: "postgresql://u:p@10.0.0.5/elimara_test" }, /not a local host/);
  refused(
    { ...safe, DATABASE_URL: "postgresql://u:p@db.example.org/elimara_test" },
    /not a local host/,
  );
  // CI service-container names are not accepted by the seed guard, even inside GitHub Actions.
  refused(
    {
      ...safe,
      CI: "true",
      GITHUB_ACTIONS: "true",
      DATABASE_URL: "postgresql://u:p@postgres/elimara_test",
    },
    /not a local host/,
  );
});

test("refuses database names other than the approved disposable names", () => {
  refused({ ...safe, DATABASE_URL: "postgresql://u:p@127.0.0.1/neondb" }, /database name/);
  refused({ ...safe, DATABASE_URL: "postgresql://u:p@127.0.0.1/elimara" }, /database name/);
  refused(
    { ...safe, DATABASE_URL: "postgresql://u:p@127.0.0.1/elimara_test%20x" },
    /percent-encoded/,
  );
});

test("refuses parameters that could redirect the connection", () => {
  refused({ ...safe, DATABASE_URL: `${localUrl}?host=evil.example.org` }, /not permitted/);
  refused({ ...safe, DATABASE_URL: `${localUrl}?schema=other` }, /public schema/);
  refused({ ...safe, DATABASE_URL: `${localUrl}?sslmode=disable&sslmode=require` }, /repeats/);
});

test("refuses NODE_ENV=production and a mismatched DIRECT_URL", () => {
  refused({ ...safe, NODE_ENV: "production" }, /NODE_ENV=production/);
  refused(
    { ...safe, DIRECT_URL: "postgresql://u:p@127.0.0.1:5433/elimara_ci" },
    /same local host, port and database/,
  );
  refused(
    { ...safe, DIRECT_URL: `postgresql://u:${secret}@ep-x.neon.tech/neondb` },
    /DIRECT_URL targets a hosted database provider/,
  );
});

test("accepts a correctly configured local disposable target and describes it without secrets", () => {
  for (const host of ["127.0.0.1", "localhost", "[::1]"]) {
    const url = `postgresql://elimara_migrator:${secret}@${host}:5433/elimara_test?schema=public`;
    const result = assertDisposableDatabaseTarget({
      ELIMARA_INTEGRATION_DB: "disposable",
      DATABASE_URL: url,
      DIRECT_URL: url,
    });
    assert.equal(result.databaseUrl, url);
    assert.match(result.description, /^local database "elimara_test" on .+:5433$/);
    assert.ok(!result.description.includes(secret));
  }
});

test("an env file never overrides shell-provided values", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "elimara-env-"));
  const file = path.join(directory, ".env");
  fs.writeFileSync(
    file,
    [
      "# comment",
      "DATABASE_URL=postgresql://u:p@ep-x.neon.tech/neondb",
      "ELIMARA_INTEGRATION_DB=disposable",
      'SEED_ADMIN_PASSWORD="from-file"',
      "OTHER=value=with=equals",
      "",
    ].join("\r\n"),
  );
  const environment = { DATABASE_URL: localUrl };
  const added = loadEnvFileWithoutOverride(file, environment);

  assert.equal(environment.DATABASE_URL, localUrl, "shell DATABASE_URL must win");
  assert.equal(environment.SEED_ADMIN_PASSWORD, "from-file");
  assert.equal(environment.OTHER, "value=with=equals");
  assert.deepEqual(added.sort(), ["ELIMARA_INTEGRATION_DB", "OTHER", "SEED_ADMIN_PASSWORD"]);
  assert.deepEqual(loadEnvFileWithoutOverride(path.join(directory, "missing.env"), {}), []);
  fs.rmSync(directory, { recursive: true, force: true });
});

test("a marker that only an env file supplies does not satisfy the guard", () => {
  // The seed checks the shell environment before reading .env, so this is the state it sees.
  refused({ DATABASE_URL: localUrl }, /ELIMARA_INTEGRATION_DB=disposable/);
});

test("seed.mjs guards before loading the client and never updates existing records", () => {
  const seed = fs.readFileSync(path.join(__dirname, "../../prisma/seed.mjs"), "utf8");
  const guardAt = seed.indexOf("assertDisposableDatabaseTarget(shellEnvironment)");
  const envAt = seed.indexOf("loadEnvFileWithoutOverride(");
  const clientAt = seed.indexOf('await import("../dist/index.js")');
  assert.ok(guardAt > 0 && envAt > guardAt && clientAt > envAt, "guard, then .env, then client");
  assert.ok(!/from "\.\.\/dist\/index\.js"/.test(seed), "no static client import before the guard");
  // Only the permission catalog uses upsert, with an empty update.
  const updates = [...seed.matchAll(/update:\s*\{([^}]*)\}/g)].map((match) => match[1].trim());
  assert.deepEqual(updates, [""]);
  assert.ok(!/\.update\(|\.updateMany\(|\.delete\(|\.deleteMany\(/.test(seed));
  assert.ok(seed.includes('ELIMARA_SEED_PLATFORM_ADMIN === "create"'));
});
