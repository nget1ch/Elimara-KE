/**
 * Focused tests for least-privilege role provisioning. Pure: a fake database records what would
 * be executed; no connection is opened.
 * Run with: node --test packages/database/scripts/lib/role-provisioning.test.cjs
 */
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const {
  RoleProvisioningError,
  passwordProblem,
  provisionRoles,
  redact,
  ROLES,
  scramSha256Verifier,
} = require("./role-provisioning.cjs");

const migratorPassword = "Mig-3f9c1a7e5b2d4c8a9e0f1b2c";
const appPassword = "App-7d1e9b3c5a2f4e6d8c0b1a2f";
const grants = [
  "GRANT USAGE ON SCHEMA public TO elimara_app",
  "GRANT USAGE, CREATE ON SCHEMA public TO elimara_migrator",
];

function fakeDb(existing = [], failOn = null) {
  const executed = [];
  return {
    executed,
    existingRoleNames: async (names) => names.filter((name) => existing.includes(name)),
    execute: async (sql) => {
      if (failOn && sql.includes(failOn)) {
        throw new Error(`simulated failure for ${sql} using ${migratorPassword}`);
      }
      executed.push(sql);
    },
  };
}

async function refused(db, environment, pattern) {
  const logs = [];
  await assert.rejects(
    provisionRoles(db, environment, grants, (line) => logs.push(line)),
    (error) => {
      assert.ok(error instanceof RoleProvisioningError);
      assert.match(error.message, pattern);
      for (const value of Object.values(environment)) {
        if (value && value.length >= 6)
          assert.ok(!error.message.includes(value), "no password in errors");
      }
      return true;
    },
  );
  assert.deepEqual(db.executed, [], "nothing may be executed when credentials are refused");
  return logs;
}

test("missing credentials fail before any statement runs", async () => {
  await refused(
    fakeDb(),
    {},
    /ELIMARA_MIGRATOR_PASSWORD is not set.*ELIMARA_APP_PASSWORD is not set.*Nothing was changed/,
  );
  await refused(
    fakeDb(),
    { ELIMARA_MIGRATOR_PASSWORD: migratorPassword },
    /ELIMARA_APP_PASSWORD is not set/,
  );
});

test("blank credentials fail", async () => {
  await refused(
    fakeDb(),
    { ELIMARA_MIGRATOR_PASSWORD: "   ", ELIMARA_APP_PASSWORD: appPassword },
    /ELIMARA_MIGRATOR_PASSWORD is blank/,
  );
  await refused(
    fakeDb(),
    { ELIMARA_MIGRATOR_PASSWORD: migratorPassword, ELIMARA_APP_PASSWORD: "" },
    /ELIMARA_APP_PASSWORD is blank/,
  );
});

test("the retired default passwords and other weak values are refused", async () => {
  await refused(
    fakeDb(),
    {
      ELIMARA_MIGRATOR_PASSWORD: "elimara_migrator_password",
      ELIMARA_APP_PASSWORD: "elimara_app_password",
    },
    /ELIMARA_MIGRATOR_PASSWORD is a retired default.*ELIMARA_APP_PASSWORD is a retired default/,
  );
  // Swapped defaults are refused too.
  await refused(
    fakeDb(),
    { ELIMARA_MIGRATOR_PASSWORD: "elimara_app_password", ELIMARA_APP_PASSWORD: appPassword },
    /retired default/,
  );
  const [migrator] = ROLES;
  assert.match(passwordProblem(migrator, "short"), /16-256 characters/);
  assert.match(passwordProblem(migrator, "has a space inside it"), /printable ASCII/);
  assert.match(passwordProblem(migrator, "pässwörd-with-ümlauts"), /printable ASCII/);
  assert.match(passwordProblem(migrator, "x".repeat(257)), /16-256 characters/);
});

test("valid explicit credentials create both roles as SCRAM verifiers, then apply the grants", async () => {
  const db = fakeDb();
  const logs = [];
  await provisionRoles(
    db,
    { ELIMARA_MIGRATOR_PASSWORD: migratorPassword, ELIMARA_APP_PASSWORD: appPassword },
    grants,
    (line) => logs.push(line),
  );

  assert.equal(db.executed.length, 4);
  assert.match(
    db.executed[0],
    /^CREATE ROLE elimara_migrator WITH LOGIN PASSWORD 'SCRAM-SHA-256\$4096:[A-Za-z0-9+/=]+\$[A-Za-z0-9+/=]+:[A-Za-z0-9+/=]+'$/,
  );
  assert.match(
    db.executed[1],
    /^CREATE ROLE elimara_app WITH LOGIN PASSWORD 'SCRAM-SHA-256\$4096:/,
  );
  assert.deepEqual(db.executed.slice(2), grants);
  for (const sql of db.executed) {
    assert.ok(
      !sql.includes(migratorPassword) && !sql.includes(appPassword),
      "plaintext never reaches SQL",
    );
    assert.ok(
      !/SUPERUSER|CREATEDB|CREATEROLE|REPLICATION|BYPASSRLS/.test(sql),
      "no extra role attributes",
    );
  }
  for (const line of logs) {
    assert.ok(
      !line.includes(migratorPassword) &&
        !line.includes(appPassword) &&
        !line.includes("SCRAM-SHA-256$"),
    );
  }
});

test("existing roles are never modified, with or without credentials", async () => {
  for (const environment of [
    {},
    { ELIMARA_MIGRATOR_PASSWORD: migratorPassword, ELIMARA_APP_PASSWORD: appPassword },
  ]) {
    const db = fakeDb(["elimara_migrator", "elimara_app"]);
    const logs = [];
    await provisionRoles(db, environment, grants, (line) => logs.push(line));
    assert.deepEqual(db.executed, grants, "only the privilege statements run");
    assert.ok(!db.executed.some((sql) => /CREATE ROLE|ALTER ROLE|PASSWORD/i.test(sql)));
    assert.equal(logs.filter((line) => line.includes("left unchanged")).length, 2);
  }
});

test("only a missing role is created; the existing one is left alone", async () => {
  const db = fakeDb(["elimara_migrator"]);
  await provisionRoles(db, { ELIMARA_APP_PASSWORD: appPassword }, grants);
  assert.equal(db.executed.filter((sql) => sql.startsWith("CREATE ROLE")).length, 1);
  assert.match(db.executed[0], /^CREATE ROLE elimara_app /);
  assert.ok(!db.executed.some((sql) => sql.includes("elimara_migrator WITH")));
});

test("database errors are redacted: no password or verifier in the message", async () => {
  const db = fakeDb([], "CREATE ROLE elimara_migrator");
  await assert.rejects(
    provisionRoles(
      db,
      { ELIMARA_MIGRATOR_PASSWORD: migratorPassword, ELIMARA_APP_PASSWORD: appPassword },
      grants,
    ),
    (error) => {
      assert.ok(error instanceof RoleProvisioningError);
      assert.ok(!error.message.includes(migratorPassword) && !error.message.includes(appPassword));
      assert.ok(!error.message.includes("SCRAM-SHA-256$"));
      assert.match(error.message, /\[redacted verifier\]/);
      return true;
    },
  );
  assert.equal(redact(`a ${appPassword} b`, [appPassword]), "a [redacted] b");
});

test("CI compatibility: pre-created roles and generated hex passwords need no change", async () => {
  const ciPassword = crypto.randomBytes(32).toString("hex"); // openssl rand -hex 32
  for (const role of ROLES) assert.equal(passwordProblem(role, ciPassword), null);
  const db = fakeDb(["elimara_migrator", "elimara_app"]);
  await provisionRoles(
    db,
    { ELIMARA_MIGRATOR_PASSWORD: ciPassword, ELIMARA_APP_PASSWORD: ciPassword },
    grants,
  );
  assert.deepEqual(db.executed, grants);

  const workflow = fs.readFileSync(
    path.join(__dirname, "../../../../.github/workflows/backend.yml"),
    "utf8",
  );
  const createAt = workflow.indexOf(
    "CREATE ROLE elimara_migrator WITH LOGIN PASSWORD :'migrator_password'",
  );
  const provisionAt = workflow.indexOf("run db:roles:provision");
  assert.ok(
    createAt > 0 && provisionAt > createAt,
    "CI creates the roles before db:roles:provision",
  );
  assert.ok(workflow.includes("\\getenv migrator_password ELIMARA_MIGRATOR_PASSWORD"));
});

test("the SQL file no longer creates roles or contains any password", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../neon-roles-provisioning.sql"), "utf8");
  assert.ok(!/CREATE ROLE/i.test(sql));
  assert.ok(!/PASSWORD\s+'/i.test(sql));
  assert.ok(!sql.includes("elimara_migrator_password") && !sql.includes("elimara_app_password"));
  assert.match(sql, /RAISE EXCEPTION 'elimara_migrator and elimara_app must be created/);
  // The privilege model is unchanged.
  for (const grant of [
    "GRANT USAGE, CREATE ON SCHEMA public TO elimara_migrator;",
    "REVOKE CREATE ON SCHEMA public FROM elimara_app;",
    "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO elimara_app;",
    "REVOKE ALL ON TABLE public._prisma_migrations FROM elimara_app;",
  ]) {
    assert.ok(sql.includes(grant), `missing: ${grant}`);
  }
});

test("the verifier matches the SCRAM-SHA-256 test vector in RFC 7677", () => {
  const salt = Buffer.from("W22ZaJ0SNY7soEsUEjb6gQ==", "base64");
  const verifier = scramSha256Verifier("pencil", salt, 4096);
  const [, keys] = verifier.split("$").slice(1);
  const [storedKey, serverKey] = keys.split(":").map((part) => Buffer.from(part, "base64"));
  const nonce = "rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0";
  const authMessage = `n=user,r=rOprNGfwEbeRWgbNEkqO,r=${nonce},s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,c=biws,r=${nonce}`;
  const clientSignature = crypto.createHmac("sha256", storedKey).update(authMessage).digest();
  const proof = Buffer.from("dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=", "base64");
  const clientKey = Buffer.from(proof.map((byte, index) => byte ^ clientSignature[index]));
  assert.deepEqual(crypto.createHash("sha256").update(clientKey).digest(), storedKey);
  const serverSignature = crypto
    .createHmac("sha256", serverKey)
    .update(authMessage)
    .digest("base64");
  assert.equal(serverSignature, "6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=");
});
