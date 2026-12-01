/**
 * Fail-closed safety guard for the PostgreSQL integration suite.
 *
 * This module must stay free of database imports so that it can be unit-tested
 * without a connection. It never includes credentials in error messages.
 */

export type IntegrationDatabaseEnvironment = Readonly<Record<string, string | undefined>>;

export const INTEGRATION_DB_CONFIRMATION_VARIABLE = "ELIMARA_INTEGRATION_DB";
export const INTEGRATION_DB_CONFIRMATION_VALUE = "disposable";

/** Hosts that are always local to the machine running the tests. */
const localHosts = new Set(["localhost", "127.0.0.1", "::1"]);

/** Service-container hostnames, accepted only inside an identified GitHub Actions run. */
const ciContainerHosts = new Set(["postgres", "db"]);

/** Exact approved database names, e.g. `elimara_test`, `elimara_ci`, `elimara_test_m5`. */
const approvedDatabaseName = /^elimara_(test|ci)(_[a-z0-9]+)?$/;

/** Retained from the original guard: any host containing these fragments is rejected. */
const prohibitedHostFragments = [
  "prod",
  "production",
  "staging",
  "elimara.com",
  "elimara-prod",
  "live",
];

/** Known hosted PostgreSQL providers, rejected with an explicit message. */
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

/**
 * Connection parameters that cannot redirect the connection or change the target
 * database. Any other parameter (for example `host`, `hostaddr`, `dbname`,
 * `options`, or `service`) is rejected.
 */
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

export class UnsafeIntegrationDatabaseError extends Error {
  constructor(message: string) {
    super(`FATAL SAFETY VIOLATION: ${message} Integration tests aborted.`);
    this.name = "UnsafeIntegrationDatabaseError";
  }
}

type ApprovedTarget = { host: string; port: string; database: string };

/**
 * Validates the integration-test environment and returns the approved
 * `DATABASE_URL`. Throws `UnsafeIntegrationDatabaseError` on any doubt.
 */
export function assertSafeIntegrationDatabase(environment: IntegrationDatabaseEnvironment): string {
  if (environment[INTEGRATION_DB_CONFIRMATION_VARIABLE] !== INTEGRATION_DB_CONFIRMATION_VALUE) {
    throw new UnsafeIntegrationDatabaseError(
      `${INTEGRATION_DB_CONFIRMATION_VARIABLE}=${INTEGRATION_DB_CONFIRMATION_VALUE} must be set to confirm the target database is disposable.`,
    );
  }
  if (environment["NODE_ENV"]?.trim().toLowerCase() === "production") {
    throw new UnsafeIntegrationDatabaseError("NODE_ENV=production is not permitted.");
  }

  const allowCiContainerHosts =
    environment["CI"] === "true" && environment["GITHUB_ACTIONS"] === "true";
  const databaseUrl = environment["DATABASE_URL"];
  const directUrl = environment["DIRECT_URL"];
  const primary = validateConnectionUrl("DATABASE_URL", databaseUrl, allowCiContainerHosts);
  const direct = validateConnectionUrl("DIRECT_URL", directUrl, allowCiContainerHosts);

  if (
    primary.host !== direct.host ||
    primary.port !== direct.port ||
    primary.database !== direct.database
  ) {
    throw new UnsafeIntegrationDatabaseError(
      "DATABASE_URL and DIRECT_URL must target the same approved host, port, and database.",
    );
  }

  return databaseUrl as string;
}

function validateConnectionUrl(
  name: string,
  value: string | undefined,
  allowCiContainerHosts: boolean,
): ApprovedTarget {
  if (!value || value.trim() === "") {
    throw new UnsafeIntegrationDatabaseError(`${name} is required.`);
  }

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new UnsafeIntegrationDatabaseError(`${name} is not a valid PostgreSQL connection URL.`);
  }

  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") {
    throw new UnsafeIntegrationDatabaseError(`${name} must use the postgresql:// scheme.`);
  }
  if (url.hash !== "") {
    throw new UnsafeIntegrationDatabaseError(`${name} must not contain a URL fragment.`);
  }

  const host = normalizeHost(url.hostname);
  if (host === "") {
    throw new UnsafeIntegrationDatabaseError(`${name} must name an explicit host.`);
  }
  for (const fragment of prohibitedHostFragments) {
    if (host.includes(fragment)) {
      throw new UnsafeIntegrationDatabaseError(
        `${name} host appears to be a prohibited or production database.`,
      );
    }
  }
  if (hostedProviderSuffixes.some((suffix) => host === suffix || host.endsWith(`.${suffix}`))) {
    throw new UnsafeIntegrationDatabaseError(
      `${name} targets a hosted database provider; only local disposable databases are allowed.`,
    );
  }
  const hostApproved =
    localHosts.has(host) || (allowCiContainerHosts && ciContainerHosts.has(host));
  if (!hostApproved) {
    throw new UnsafeIntegrationDatabaseError(
      `${name} host is not approved; use localhost, 127.0.0.1, or ::1.`,
    );
  }

  const encodedPath = url.pathname;
  if (encodedPath.includes("%")) {
    throw new UnsafeIntegrationDatabaseError(`${name} database name must not be percent-encoded.`);
  }
  const database = encodedPath.startsWith("/") ? encodedPath.slice(1) : encodedPath;
  if (!approvedDatabaseName.test(database)) {
    throw new UnsafeIntegrationDatabaseError(
      `${name} database name must exactly match ${approvedDatabaseName.source}.`,
    );
  }

  const seen = new Set<string>();
  for (const key of url.searchParams.keys()) {
    const normalizedKey = key.toLowerCase();
    if (!allowedQueryParameters.has(normalizedKey)) {
      throw new UnsafeIntegrationDatabaseError(
        `${name} contains a connection parameter that is not permitted.`,
      );
    }
    if (seen.has(normalizedKey)) {
      throw new UnsafeIntegrationDatabaseError(`${name} repeats a connection parameter.`);
    }
    seen.add(normalizedKey);
  }
  const schema = url.searchParams.get("schema");
  if (schema !== null && schema !== "public") {
    throw new UnsafeIntegrationDatabaseError(`${name} may only select the public schema.`);
  }

  return { host, port: url.port || "5432", database };
}

function normalizeHost(hostname: string): string {
  const lowered = hostname.toLowerCase();
  const unbracketed =
    lowered.startsWith("[") && lowered.endsWith("]") ? lowered.slice(1, -1) : lowered;
  return unbracketed.endsWith(".") ? unbracketed.slice(0, -1) : unbracketed;
}
