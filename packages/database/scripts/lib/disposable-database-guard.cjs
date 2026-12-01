/**
 * Fail-closed guard for scripts that write to a database (for example the development seed).
 *
 * It mirrors the rules of `apps/api/test/integration/database-safety.ts`, with one difference:
 * only hosts local to this machine are accepted (no CI service-container hosts). Keep the two in
 * step when either changes.
 *
 * The guard is pure: it reads only the environment object it is given, never opens a
 * connection, and never includes a URL, password or other value in its messages.
 */

const CONFIRMATION_VARIABLE = "ELIMARA_INTEGRATION_DB";
const CONFIRMATION_VALUE = "disposable";

const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

/** Exact approved database names, e.g. `elimara_test`, `elimara_ci`, `elimara_test_m5`. */
const approvedDatabaseName = /^elimara_(test|ci)(_[a-z0-9]+)?$/;

const prohibitedHostFragments = [
  "prod",
  "production",
  "staging",
  "elimara.com",
  "elimara-prod",
  "live",
];

const hostedProviderSuffixes = [
  "neon.tech",
  "supabase.co",
  "supabase.com",
  "amazonaws.com",
  "azure.com",
  "windows.net",
  "googleapis.com",
  "cloudsql.net",
  "render.com",
  "railway.app",
  "rlwy.net",
  "aivencloud.com",
  "ondigitalocean.com",
  "digitalocean.com",
  "herokuapp.com",
  "cockroachlabs.cloud",
  "timescale.com",
  "tsdb.cloud",
  "crunchydata.com",
  "elephantsql.com",
];

/** Parameters that cannot redirect the connection or change the target database. */
const allowedQueryParameters = new Set([
  "schema",
  "sslmode",
  "connect_timeout",
  "connection_limit",
  "pool_timeout",
  "socket_timeout",
  "statement_cache_size",
  "application_name",
]);

class UnsafeDatabaseTargetError extends Error {
  constructor(message) {
    super(`REFUSED: ${message} No database connection was opened.`);
    this.name = "UnsafeDatabaseTargetError";
  }
}

function normalizeHost(hostname) {
  const lowered = hostname.toLowerCase();
  const unbracketed =
    lowered.startsWith("[") && lowered.endsWith("]") ? lowered.slice(1, -1) : lowered;
  return unbracketed.endsWith(".") ? unbracketed.slice(0, -1) : unbracketed;
}

function validateConnectionUrl(name, value) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new UnsafeDatabaseTargetError(`${name} must be set explicitly in the shell.`);
  }
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new UnsafeDatabaseTargetError(`${name} is not a valid PostgreSQL connection URL.`);
  }
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new UnsafeDatabaseTargetError(`${name} must use the postgresql:// scheme.`);
  }
  if (url.hash !== "") {
    throw new UnsafeDatabaseTargetError(`${name} must not contain a URL fragment.`);
  }

  const host = normalizeHost(url.hostname);
  if (host === "") {
    throw new UnsafeDatabaseTargetError(`${name} must name an explicit host.`);
  }
  if (prohibitedHostFragments.some((fragment) => host.includes(fragment))) {
    throw new UnsafeDatabaseTargetError(
      `${name} host appears to be a production, staging or live database.`,
    );
  }
  if (hostedProviderSuffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) {
    throw new UnsafeDatabaseTargetError(
      `${name} targets a hosted database provider; only a local disposable database is allowed.`,
    );
  }
  if (!localHosts.has(host)) {
    throw new UnsafeDatabaseTargetError(
      `${name} host is not a local host; use localhost, 127.0.0.1 or ::1.`,
    );
  }

  if (url.pathname.includes("%")) {
    throw new UnsafeDatabaseTargetError(`${name} database name must not be percent-encoded.`);
  }
  const database = url.pathname.startsWith("/") ? url.pathname.slice(1) : url.pathname;
  if (!approvedDatabaseName.test(database)) {
    throw new UnsafeDatabaseTargetError(
      `${name} database name must exactly match ${approvedDatabaseName.source}.`,
    );
  }

  const seen = new Set();
  for (const key of url.searchParams.keys()) {
    const normalizedKey = key.toLowerCase();
    if (!allowedQueryParameters.has(normalizedKey)) {
      throw new UnsafeDatabaseTargetError(
        `${name} contains a connection parameter that is not permitted.`,
      );
    }
    if (seen.has(normalizedKey)) {
      throw new UnsafeDatabaseTargetError(`${name} repeats a connection parameter.`);
    }
    seen.add(normalizedKey);
  }
  const schema = url.searchParams.get("schema");
  if (schema !== null && schema !== "public") {
    throw new UnsafeDatabaseTargetError(`${name} may only select the public schema.`);
  }

  return { host, port: url.port || "5432", database };
}

/**
 * Returns the approved `DATABASE_URL` and a credential-free description of the target, or
 * throws `UnsafeDatabaseTargetError`. Pass the environment exactly as the shell provided it,
 * before any `.env` file is read, so that a file can never supply the target or the marker.
 */
function assertDisposableDatabaseTarget(environment) {
  if (environment[CONFIRMATION_VARIABLE] !== CONFIRMATION_VALUE) {
    throw new UnsafeDatabaseTargetError(
      `${CONFIRMATION_VARIABLE}=${CONFIRMATION_VALUE} must be set in the shell to confirm the target is disposable.`,
    );
  }
  if (environment.NODE_ENV?.trim().toLowerCase() === "production") {
    throw new UnsafeDatabaseTargetError("NODE_ENV=production is not permitted.");
  }

  const target = validateConnectionUrl("DATABASE_URL", environment.DATABASE_URL);
  if (environment.DIRECT_URL !== undefined) {
    const direct = validateConnectionUrl("DIRECT_URL", environment.DIRECT_URL);
    if (
      direct.host !== target.host ||
      direct.port !== target.port ||
      direct.database !== target.database
    ) {
      throw new UnsafeDatabaseTargetError(
        "DATABASE_URL and DIRECT_URL must target the same local host, port and database.",
      );
    }
  }

  return {
    databaseUrl: environment.DATABASE_URL,
    description: `local database "${target.database}" on ${target.host}:${target.port}`,
  };
}

module.exports = {
  CONFIRMATION_VARIABLE,
  CONFIRMATION_VALUE,
  UnsafeDatabaseTargetError,
  assertDisposableDatabaseTarget,
};
