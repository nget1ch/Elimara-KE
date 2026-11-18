/**
 * Least-privilege role provisioning for elimara_migrator and elimara_app.
 *
 * Security rules:
 * - A role is created only when it does not exist, and only from a password supplied
 *   explicitly in the environment (ELIMARA_MIGRATOR_PASSWORD, ELIMARA_APP_PASSWORD). There is
 *   no default, fallback or publicly known password.
 * - The plaintext password never reaches PostgreSQL: a SCRAM-SHA-256 verifier is computed here
 *   and sent instead, so it cannot appear in SQL text, server statement logs or error output.
 * - An existing role is never altered: its password and attributes are left unchanged.
 * - Credentials are validated before any statement runs; on any problem nothing is executed.
 * - Messages never contain a password, a verifier or a connection string.
 */
const crypto = require("node:crypto");

const ROLES = [
  { name: "elimara_migrator", passwordVariable: "ELIMARA_MIGRATOR_PASSWORD" },
  { name: "elimara_app", passwordVariable: "ELIMARA_APP_PASSWORD" },
];

/** Passwords previously hard-coded in neon-roles-provisioning.sql. Never accepted. */
const RETIRED_DEFAULT_PASSWORDS = new Set(["elimara_migrator_password", "elimara_app_password"]);

const SCRAM_ITERATIONS = 4096;
const MIN_LENGTH = 16;
const MAX_LENGTH = 256;
/** Printable ASCII without spaces: SASLprep leaves these unchanged, and they need no quoting. */
const allowedPassword = /^[\x21-\x7e]+$/;

class RoleProvisioningError extends Error {
  constructor(message) {
    super(message);
    this.name = "RoleProvisioningError";
  }
}

/** Returns a problem description for an unusable password, or null. Never echoes the value. */
function passwordProblem(role, value) {
  if (value === undefined) return `${role.passwordVariable} is not set`;
  if (value.trim() === "") return `${role.passwordVariable} is blank`;
  if (value.length < MIN_LENGTH || value.length > MAX_LENGTH) {
    return `${role.passwordVariable} must be ${MIN_LENGTH}-${MAX_LENGTH} characters long`;
  }
  if (!allowedPassword.test(value)) {
    return `${role.passwordVariable} must contain only printable ASCII characters without spaces`;
  }
  if (RETIRED_DEFAULT_PASSWORDS.has(value) || value === role.name) {
    return `${role.passwordVariable} is a retired default or otherwise predictable password`;
  }
  return null;
}

/**
 * PostgreSQL SCRAM-SHA-256 verifier (the format stored in pg_authid.rolpassword):
 * SCRAM-SHA-256$<iterations>:<salt>$<StoredKey>:<ServerKey>
 */
function scramSha256Verifier(
  password,
  salt = crypto.randomBytes(16),
  iterations = SCRAM_ITERATIONS,
) {
  const saltedPassword = crypto.pbkdf2Sync(
    Buffer.from(password, "utf8"),
    salt,
    iterations,
    32,
    "sha256",
  );
  const clientKey = crypto.createHmac("sha256", saltedPassword).update("Client Key").digest();
  const storedKey = crypto.createHash("sha256").update(clientKey).digest();
  const serverKey = crypto.createHmac("sha256", saltedPassword).update("Server Key").digest();
  return `SCRAM-SHA-256$${iterations}:${salt.toString("base64")}$${storedKey.toString("base64")}:${serverKey.toString("base64")}`;
}

/** Removes every given secret from a message before it is printed. */
function redact(message, secrets) {
  let text = String(message ?? "");
  for (const secret of secrets) {
    if (secret) text = text.split(secret).join("[redacted]");
  }
  return text.replace(/SCRAM-SHA-256\$[^\s'"]+/g, "[redacted verifier]");
}

/**
 * Provisions the roles.
 * @param {{ existingRoleNames(names: string[]): Promise<string[]>, execute(sql: string): Promise<void> }} db
 * @param {Record<string, string | undefined>} environment
 * @param {string[]} grantStatements statements from neon-roles-provisioning.sql
 * @param {(line: string) => void} log
 */
async function provisionRoles(db, environment, grantStatements, log = () => {}) {
  const secrets = ROLES.map((role) => environment[role.passwordVariable]);
  try {
    const existing = new Set(await db.existingRoleNames(ROLES.map((role) => role.name)));
    const missing = ROLES.filter((role) => !existing.has(role.name));

    const problems = missing
      .map((role) => passwordProblem(role, environment[role.passwordVariable]))
      .filter(Boolean);
    if (problems.length > 0) {
      throw new RoleProvisioningError(
        `Cannot create missing role(s): ${problems.join("; ")}. Nothing was changed.`,
      );
    }

    for (const role of ROLES) {
      if (existing.has(role.name)) {
        log(`- ${role.name}: already exists; password and attributes left unchanged`);
      }
    }
    for (const role of missing) {
      const verifier = scramSha256Verifier(environment[role.passwordVariable]);
      await db.execute(`CREATE ROLE ${role.name} WITH LOGIN PASSWORD '${verifier}'`);
      log(
        `- ${role.name}: created from ${role.passwordVariable} (stored as a SCRAM-SHA-256 verifier)`,
      );
    }

    for (const statement of grantStatements) {
      await db.execute(statement);
    }
    log(`- ${grantStatements.length} privilege statements applied`);
  } catch (error) {
    const safe = new RoleProvisioningError(
      redact(error instanceof Error ? error.message : error, secrets),
    );
    throw safe;
  }
}

module.exports = {
  ROLES,
  RETIRED_DEFAULT_PASSWORDS,
  RoleProvisioningError,
  passwordProblem,
  provisionRoles,
  redact,
  scramSha256Verifier,
};
