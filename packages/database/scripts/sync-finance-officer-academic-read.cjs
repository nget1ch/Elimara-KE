/**
 * Operator script to synchronize academics.configuration.read to finance_officer roles.
 *
 * Safety rules (packages/database/scripts/lib/disposable-database-guard.cjs):
 * - Target database must be explicitly approved via ELIMARA_INTEGRATION_DB=disposable
 *   and a local disposable database name.
 * - Production and hosted targets are refused before any connection is opened.
 * - Passwords and connection strings are never logged.
 * - Strictly idempotent: safe to run multiple times without duplication or side-effects.
 */
const fs = require("node:fs");
const path = require("node:path");
const {
  assertDisposableDatabaseTarget,
  UnsafeDatabaseTargetError,
} = require("./lib/disposable-database-guard.cjs");
const { loadEnvFileWithoutOverride } = require("./lib/env-file.cjs");

const scriptDirectory = __dirname;
const repositoryRoot = path.resolve(scriptDirectory, "../../..");

// 1. Refuse unsafe targets using shell environment only
const shellEnvironment = { ...process.env };
let approved;
try {
  approved = assertDisposableDatabaseTarget(shellEnvironment);
} catch (error) {
  if (error instanceof UnsafeDatabaseTargetError) {
    console.error(`Sync script ${error.message}`);
    process.exit(1);
  }
  throw error;
}

// 2. Load env file only for missing non-target vars
loadEnvFileWithoutOverride(path.join(repositoryRoot, ".env"), process.env);

// 3. Import database client
const { createDatabaseClient } = require("../dist/index.js");
const prisma = createDatabaseClient(approved.databaseUrl);

async function main() {
  console.log(`Synchronizing finance_officer permissions into ${approved.description}...`);
  const sqlFile = path.join(scriptDirectory, "sync-finance-officer-academic-read.sql");
  const sql = fs.readFileSync(sqlFile, "utf8");

  try {
    const count = await prisma.$executeRawUnsafe(sql);
    console.log(`✓ Synchronized academics.configuration.read to finance_officer roles (affected rows: ${count}).`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error("❌ Synchronization failed:", error instanceof Error ? error.message : "unknown error");
    process.exit(1);
  });
}

module.exports = { main };

