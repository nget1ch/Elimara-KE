import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ensureDatabaseConnected, getTestPrismaClient } from "./setup.js";

/**
 * Proves that the runtime role cannot read or modify Prisma's migration history after
 * migrations have been applied. Must run as `elimara_app`; any other role fails the test
 * rather than skipping it.
 *
 * Write attempts use `WHERE false` so that, even if privileges were misconfigured, no
 * migration-history row could be changed. TRUNCATE is verified through the privilege
 * catalogue instead of being executed.
 */
const runtimeRole = "elimara_app";
const migrationHistoryTable = "public._prisma_migrations";
const permissionDenied = /permission denied for table _prisma_migrations/;

describe("PostgreSQL Integration: runtime role and Prisma migration history", () => {
  const prisma = getTestPrismaClient();

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it("runs as the runtime role against a migrated database", async () => {
    const [identity] = await prisma.$queryRaw<
      Array<{ currentUser: string; migrationTableExists: boolean }>
    >`
      SELECT current_user AS "currentUser",
             to_regclass(${migrationHistoryTable}::text) IS NOT NULL AS "migrationTableExists"
    `;

    expect(identity?.currentUser).toBe(runtimeRole);
    expect(identity?.migrationTableExists).toBe(true);
  });

  it("holds no table or column privilege on the migration history", async () => {
    const [privileges] = await prisma.$queryRaw<
      Array<{
        select: boolean;
        insert: boolean;
        update: boolean;
        delete: boolean;
        truncate: boolean;
        references: boolean;
        trigger: boolean;
        anyColumn: boolean;
      }>
    >`
      SELECT
        has_table_privilege(current_user, ${migrationHistoryTable}::text, 'SELECT') AS "select",
        has_table_privilege(current_user, ${migrationHistoryTable}::text, 'INSERT') AS "insert",
        has_table_privilege(current_user, ${migrationHistoryTable}::text, 'UPDATE') AS "update",
        has_table_privilege(current_user, ${migrationHistoryTable}::text, 'DELETE') AS "delete",
        has_table_privilege(current_user, ${migrationHistoryTable}::text, 'TRUNCATE') AS "truncate",
        has_table_privilege(current_user, ${migrationHistoryTable}::text, 'REFERENCES') AS "references",
        has_table_privilege(current_user, ${migrationHistoryTable}::text, 'TRIGGER') AS "trigger",
        has_any_column_privilege(
          current_user,
          ${migrationHistoryTable}::text,
          'SELECT, INSERT, UPDATE, REFERENCES'
        ) AS "anyColumn"
    `;

    expect(privileges).toEqual({
      select: false,
      insert: false,
      update: false,
      delete: false,
      truncate: false,
      references: false,
      trigger: false,
      anyColumn: false,
    });
  });

  it("cannot read migration-history records", async () => {
    await expect(
      prisma.$queryRawUnsafe('SELECT "migration_name" FROM "_prisma_migrations" LIMIT 1'),
    ).rejects.toThrow(permissionDenied);
  });

  it("cannot insert, update, or delete migration-history records", async () => {
    await expect(
      prisma.$executeRawUnsafe(
        `INSERT INTO "_prisma_migrations" ("id", "checksum", "migration_name")
         SELECT 'denied', 'denied', 'denied' WHERE false`,
      ),
    ).rejects.toThrow(permissionDenied);
    await expect(
      prisma.$executeRawUnsafe(`UPDATE "_prisma_migrations" SET "logs" = 'denied' WHERE false`),
    ).rejects.toThrow(permissionDenied);
    await expect(
      prisma.$executeRawUnsafe(`DELETE FROM "_prisma_migrations" WHERE false`),
    ).rejects.toThrow(permissionDenied);
  });
});
