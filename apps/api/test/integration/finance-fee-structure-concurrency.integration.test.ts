import { randomUUID } from "node:crypto";
import { PrismaFinanceStore } from "@elimara/database";
import { afterAll, beforeAll, describe, expect, it, onTestFailed } from "vitest";
import { createTestSchool, ensureDatabaseConnected, getTestPrismaClient } from "./setup.js";

type TransactionIdentity = {
  pid: number;
  transactionId: string;
  transactionStartedAt: string;
};

type LockWaitObservation = TransactionIdentity & {
  query: string;
  blockingPids: number[];
};

type OperationResult<T> =
  | { status: "fulfilled"; value: T }
  | { status: "rejected"; reason: unknown };

type ChargeSnapshot = {
  id: string;
  structureName: string;
  totalAmount: string;
  idempotencyKey: string;
  items: Array<{ name: string; amount: string }>;
};

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function observeResult<T>(promise: Promise<T>): Promise<OperationResult<T>> {
  return promise.then(
    (value) => ({ status: "fulfilled", value }),
    (reason: unknown) => ({ status: "rejected", reason }),
  );
}

function recordFailure<T>(failures: unknown[], operation: () => Promise<T>): () => Promise<T> {
  return async () => {
    try {
      return await operation();
    } catch (error) {
      failures.push(error);
      throw error;
    }
  };
}

async function waitForLockAcquisition(
  acquisition: Promise<TransactionIdentity>,
  transactionOutcome: Promise<OperationResult<void>>,
  operationDescription: string,
): Promise<TransactionIdentity> {
  return Promise.race([
    acquisition,
    transactionOutcome.then((outcome) => {
      if (outcome.status === "rejected") throw outcome.reason;
      throw new Error(`${operationDescription} completed without acquiring its lock.`);
    }),
  ]);
}

async function releaseAndSettle(
  releaseLock: () => void,
  lockHolderOutcome: Promise<OperationResult<void>> | null,
  launchedOperations: Promise<unknown>[],
  operationFailure: { reason: unknown } | null,
): Promise<void> {
  releaseLock();
  const lockHolderResult = lockHolderOutcome
    ? await lockHolderOutcome
    : { status: "fulfilled" as const, value: undefined };
  await Promise.all(launchedOperations);

  if (operationFailure) {
    if (lockHolderResult.status === "rejected") {
      throw new AggregateError(
        [operationFailure.reason, lockHolderResult.reason],
        "The scenario failed and its lock-holder transaction also failed during cleanup.",
      );
    }
    throw operationFailure.reason;
  }
  if (lockHolderResult.status === "rejected") throw lockHolderResult.reason;
}

function persistedChargeSnapshot(charge: {
  id: string;
  structureName: string;
  totalAmount: { toFixed(decimalPlaces: number): string };
  idempotencyKey: string;
  items: Array<{ name: string; amount: { toFixed(decimalPlaces: number): string } }>;
}): ChargeSnapshot {
  return {
    id: charge.id,
    structureName: charge.structureName,
    totalAmount: charge.totalAmount.toFixed(2),
    idempotencyKey: charge.idempotencyKey,
    items: charge.items.map((item) => ({
      name: item.name,
      amount: item.amount.toFixed(2),
    })),
  };
}

function returnedChargeSnapshot(
  charge: Awaited<ReturnType<PrismaFinanceStore["postCharge"]>>,
  idempotencyKey: string,
): ChargeSnapshot | null {
  if (!charge) return null;
  return {
    id: charge.id,
    structureName: charge.structureName,
    totalAmount: charge.totalAmount,
    idempotencyKey,
    items: charge.items.map(({ name, amount }) => ({ name, amount })),
  };
}

describe("PostgreSQL integration: fee-structure edit and charge posting serialization", () => {
  const prisma = getTestPrismaClient();
  const store = new PrismaFinanceStore(prisma);
  let schoolId = "";
  let userId = "";
  let studentId = "";
  let accountId = "";
  let yearId = "";
  let termId = "";
  let classId = "";
  let feeStructureId = "";
  const testFailures: unknown[] = [];

  beforeAll(
    recordFailure(testFailures, async () => {
      await ensureDatabaseConnected(prisma);
      const school = await createTestSchool(prisma, "Finance Concurrency");
      schoolId = school.id;

      const user = await prisma.user.create({
        data: { email: `finance-concurrency-${randomUUID()}@example.test`, status: "ACTIVE" },
      });
      userId = user.id;

      const year = await prisma.academicYear.create({
        data: {
          schoolId,
          name: `Finance Year ${randomUUID().slice(0, 6)}`,
          nameKey: `finance-year-${randomUUID()}`,
          startsOn: new Date("2026-01-01"),
          endsOn: new Date("2026-12-31"),
          status: "ACTIVE",
        },
      });
      yearId = year.id;

      const term = await prisma.term.create({
        data: {
          schoolId,
          academicYearId: yearId,
          name: "Term 1",
          nameKey: `term-1-${randomUUID()}`,
          startsOn: new Date("2026-01-05"),
          endsOn: new Date("2026-04-30"),
          status: "ACTIVE",
        },
      });
      termId = term.id;

      const academicClass = await prisma.academicClass.create({
        data: {
          schoolId,
          academicYearId: yearId,
          name: "Grade 4",
          nameKey: `grade-4-${randomUUID()}`,
          status: "ACTIVE",
        },
      });
      classId = academicClass.id;

      const student = await prisma.student.create({
        data: {
          schoolId,
          admissionYearId: yearId,
          admissionNumber: `FIN-${randomUUID().slice(0, 8)}`,
          givenName: "Amina",
          familyName: "Otieno",
          status: "ACTIVE",
        },
      });
      studentId = student.id;

      await prisma.studentPlacement.create({
        data: {
          schoolId,
          studentId,
          academicYearId: yearId,
          classId,
          assignedByUserId: userId,
          endedAt: null,
        },
      });

      const account = await prisma.studentFinancialAccount.create({
        data: { schoolId, studentId },
      });
      accountId = account.id;

      const structure = await prisma.feeStructure.create({
        data: {
          schoolId,
          academicYearId: yearId,
          termId,
          classId,
          name: "Term Fee",
          nameKey: `term-fee-${randomUUID()}`,
          status: "ACTIVE",
          createdByUserId: userId,
          items: {
            create: [
              {
                name: "Tuition",
                nameKey: `tuition-${randomUUID()}`,
                amount: "1000.00",
                position: 0,
              },
            ],
          },
        },
      });
      feeStructureId = structure.id;
    }),
  );

  async function cleanupFixture(): Promise<void> {
    const cleanupErrors: Array<{ operation: string; reason: unknown }> = [];
    const attemptCleanup = async (
      operation: string,
      action: () => Promise<unknown>,
    ): Promise<void> => {
      try {
        await action();
      } catch (reason) {
        cleanupErrors.push({ operation, reason });
      }
    };

    if (schoolId) {
      await attemptCleanup("school-scoped audit events", () =>
        prisma.securityAuditEvent.deleteMany({ where: { schoolId } }),
      );
      await attemptCleanup("fee charge items", () =>
        prisma.feeChargeItem.deleteMany({ where: { schoolId } }),
      );
      await attemptCleanup("student fee charges", () =>
        prisma.studentFeeCharge.deleteMany({ where: { schoolId, accountId } }),
      );
      await attemptCleanup("fee structure items", () =>
        prisma.feeStructureItem.deleteMany({ where: { schoolId, feeStructureId } }),
      );
      await attemptCleanup("fee structure", () =>
        prisma.feeStructure.deleteMany({ where: { schoolId, id: feeStructureId } }),
      );
      await attemptCleanup("student financial account", () =>
        prisma.studentFinancialAccount.deleteMany({ where: { schoolId, id: accountId } }),
      );
      await attemptCleanup("student placement", () =>
        prisma.studentPlacement.deleteMany({
          where: { schoolId, studentId, academicYearId: yearId, classId, assignedByUserId: userId },
        }),
      );
      await attemptCleanup("student", () =>
        prisma.student.deleteMany({ where: { schoolId, id: studentId } }),
      );
      await attemptCleanup("academic class", () =>
        prisma.academicClass.deleteMany({ where: { schoolId, id: classId } }),
      );
      await attemptCleanup("term", () =>
        prisma.term.deleteMany({ where: { schoolId, id: termId } }),
      );
      await attemptCleanup("academic year", () =>
        prisma.academicYear.deleteMany({ where: { schoolId, id: yearId } }),
      );
      await attemptCleanup("school fixture", () =>
        prisma.school.deleteMany({ where: { id: schoolId } }),
      );

      await attemptCleanup("fixture verification", async () => {
        const remainingCounts = await Promise.all([
          prisma.school.count({ where: { id: schoolId } }),
          prisma.securityAuditEvent.count({ where: { schoolId } }),
          prisma.academicYear.count({ where: { schoolId, id: yearId } }),
          prisma.term.count({ where: { schoolId, id: termId } }),
          prisma.academicClass.count({ where: { schoolId, id: classId } }),
          prisma.student.count({ where: { schoolId, id: studentId } }),
          prisma.studentPlacement.count({ where: { schoolId, studentId } }),
          prisma.studentFinancialAccount.count({ where: { schoolId, id: accountId } }),
          prisma.feeStructure.count({ where: { schoolId, id: feeStructureId } }),
          prisma.feeStructureItem.count({ where: { schoolId, feeStructureId } }),
          prisma.studentFeeCharge.count({ where: { schoolId, accountId } }),
          prisma.feeChargeItem.count({ where: { schoolId } }),
        ]);
        if (remainingCounts.some((count) => count !== 0)) {
          throw new Error(
            `Finance concurrency fixture cleanup left records behind (counts: ${remainingCounts.join(", ")}).`,
          );
        }
      });
    }

    if (userId) {
      await attemptCleanup("test user", () => prisma.user.deleteMany({ where: { id: userId } }));
      await attemptCleanup("test user verification", async () => {
        if (await prisma.user.count({ where: { id: userId } })) {
          throw new Error("Finance concurrency fixture cleanup left the test user behind.");
        }
      });
    }

    if (cleanupErrors.length > 0) {
      throw new AggregateError(
        cleanupErrors.map(({ reason }) => reason),
        `Finance concurrency fixture cleanup failed: ${cleanupErrors.map(({ operation }) => operation).join(", ")}.`,
      );
    }
  }

  afterAll(async () => {
    let cleanupFailure: unknown;
    let cleanupFailed = false;
    try {
      await cleanupFixture();
    } catch (error) {
      cleanupFailed = true;
      cleanupFailure = error;
    }

    try {
      await prisma.$disconnect();
    } catch (error) {
      if (cleanupFailed) {
        cleanupFailure = new AggregateError(
          [cleanupFailure, error],
          "Fixture cleanup and Prisma disconnect both failed.",
        );
      } else {
        cleanupFailed = true;
        cleanupFailure = error;
      }
    }

    if (cleanupFailed && testFailures.length > 0) {
      throw new AggregateError(
        [...testFailures, cleanupFailure],
        "Finance concurrency test and fixture cleanup failed.",
      );
    }
    if (cleanupFailed) throw cleanupFailure;
  });

  async function getTransactionIdentity(pid: number): Promise<TransactionIdentity> {
    const [row] = await prisma.$queryRaw<
      Array<{
        pid: number;
        transactionId: string | null;
        transactionStartedAt: string | null;
      }>
    >`
      SELECT
        pid,
        backend_xid::text AS "transactionId",
        xact_start::text AS "transactionStartedAt"
      FROM pg_stat_activity
      WHERE datname = current_database()
        AND pid = ${pid}
    `;
    if (!row?.transactionId || !row.transactionStartedAt) {
      throw new Error(`PostgreSQL backend ${pid} has no observable active transaction.`);
    }
    return {
      pid: row.pid,
      transactionId: row.transactionId,
      transactionStartedAt: row.transactionStartedAt,
    };
  }

  /**
   * Polls PostgreSQL lock state for the expected SQL shape and blocker identity.
   * PostgreSQL activity does not expose Prisma's operation promise or bind
   * values, so this is causal lock-chain evidence, not exact call-to-backend
   * correlation.
   */
  async function waitForLockWaiter(
    blocker: TransactionIdentity,
    expectedStructureId: string,
    isExpectedQuery: (query: string) => boolean,
    operationDescription: string,
    timeoutMs = 10_000,
  ): Promise<LockWaitObservation> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const waiters = await prisma.$queryRaw<
        Array<{
          pid: number;
          transactionId: string | null;
          transactionStartedAt: string | null;
          query: string;
          blockingPids: number[];
        }>
      >`
        SELECT
          activity.pid,
          activity.backend_xid::text AS "transactionId",
          activity.xact_start::text AS "transactionStartedAt",
          activity.query,
          pg_blocking_pids(activity.pid) AS "blockingPids"
        FROM pg_stat_activity AS activity
        WHERE activity.datname = current_database()
          AND activity.pid <> pg_backend_pid()
          AND activity.pid <> ${blocker.pid}
          AND activity.state = 'active'
          AND activity.wait_event_type = 'Lock'
          AND ${blocker.pid} = ANY(pg_blocking_pids(activity.pid))
          AND EXISTS (
            SELECT 1
            FROM pg_stat_activity AS blocker_activity
            WHERE blocker_activity.pid = ${blocker.pid}
              AND blocker_activity.datname = current_database()
              AND blocker_activity.backend_xid::text = ${blocker.transactionId}
              AND blocker_activity.xact_start::text = ${blocker.transactionStartedAt}
          )
      `;
      const matching = waiters.filter((waiter) => isExpectedQuery(waiter.query));
      if (matching.length > 1) {
        throw new Error(
          `More than one PostgreSQL transaction matched the ${operationDescription} lock wait for fee structure ${expectedStructureId}.`,
        );
      }
      const waiter = matching[0];
      if (waiter) {
        if (!waiter.transactionId || !waiter.transactionStartedAt) {
          throw new Error(
            `The ${operationDescription} waiter has no observable PostgreSQL transaction identity.`,
          );
        }
        return {
          pid: waiter.pid,
          transactionId: waiter.transactionId,
          transactionStartedAt: waiter.transactionStartedAt,
          query: waiter.query,
          blockingPids: waiter.blockingPids,
        };
      }

      // This interval only throttles polling; passing requires the database
      // lock wait and blocker identity above to be observed.
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    throw new Error(
      `The ${operationDescription} for fee structure ${expectedStructureId} did not reach PostgreSQL and wait on the expected lock.`,
    );
  }

  async function resetStructure(items: Array<{ name: string; amount: string }>): Promise<void> {
    await prisma.feeChargeItem.deleteMany({ where: { schoolId } });
    await prisma.studentFeeCharge.deleteMany({ where: { schoolId, accountId } });
    await prisma.feeStructureItem.deleteMany({ where: { schoolId, feeStructureId } });
    await prisma.feeStructureItem.createMany({
      data: items.map((item, position) => ({
        schoolId,
        feeStructureId,
        name: item.name,
        nameKey: `${item.name.toLowerCase().replace(/\s+/g, "-")}-${randomUUID()}`,
        amount: item.amount,
        position,
      })),
    });
    await prisma.feeStructure.update({
      where: { schoolId_id: { schoolId, id: feeStructureId } },
      data: { name: "Term Fee", nameKey: `term-fee-${randomUUID()}` },
    });
  }

  function feeStructureLockQuery(query: string): boolean {
    return (
      /^\s*SELECT\b/i.test(query) &&
      /FROM\s+"?fee_structures"?/i.test(query) &&
      /\bFOR UPDATE\b/i.test(query)
    );
  }

  it("edit wins: actual store edit owns the structure lock before posting waits", async () => {
    onTestFailed(({ task }) => {
      testFailures.push(...(task.result?.errors ?? []));
    });
    await resetStructure([
      { name: "Tuition", amount: "1000.00" },
      { name: "Transport", amount: "200.00" },
    ]);
    const originalItem = await prisma.feeStructureItem.findFirstOrThrow({
      where: { schoolId, feeStructureId, name: "Tuition" },
      select: { id: true },
    });

    const itemLockAcquired = deferred<TransactionIdentity>();
    const releaseItemLock = deferred<void>();
    let itemLockTransactionOutcome: Promise<OperationResult<void>> | null = null;
    let editOutcome: Promise<
      OperationResult<Awaited<ReturnType<typeof store.updateFeeStructure>>>
    > | null = null;
    let postOutcome: Promise<OperationResult<Awaited<ReturnType<typeof store.postCharge>>>> | null =
      null;
    const launchedOperations: Promise<unknown>[] = [];
    let operationFailure: { reason: unknown } | null = null;
    const chargeIdempotencyKey = `edit-wins-${randomUUID()}`;

    try {
      itemLockTransactionOutcome = observeResult(
        prisma.$transaction(
          async (tx) => {
            const [backend] = await tx.$queryRaw<Array<{ pid: number }>>`
          SELECT pg_backend_pid()::int AS pid, txid_current()
        `;
            await tx.$queryRaw`
          SELECT "id"
          FROM "fee_structure_items"
          WHERE "school_id" = ${schoolId}::uuid
            AND "fee_structure_id" = ${feeStructureId}::uuid
            AND "id" = ${originalItem.id}::uuid
          FOR UPDATE
        `;
            itemLockAcquired.resolve(await getTransactionIdentity(backend.pid));
            await releaseItemLock.promise;
          },
          { timeout: 25_000, maxWait: 10_000 },
        ),
      );
      const itemLockHolder = await waitForLockAcquisition(
        itemLockAcquired.promise,
        itemLockTransactionOutcome,
        "The edit-wins item-lock transaction",
      );

      editOutcome = observeResult(
        store.updateFeeStructure({
          schoolId,
          actorUserId: userId,
          requestId: `it-edit-wins-${randomUUID()}`,
          feeStructureId,
          academicYearId: yearId,
          termId,
          classId,
          name: "Updated Term Fee",
          items: [
            { name: "Tuition Revised", amount: "1250.00" },
            { name: "Materials", amount: "275.00" },
          ],
        }),
      );
      launchedOperations.push(editOutcome);

      const editWait = await waitForLockWaiter(
        itemLockHolder,
        feeStructureId,
        (query) => /^\s*DELETE\s+FROM\s+"?fee_structure_items"?/i.test(query),
        "the actual fee-structure edit deleting its old items",
      );
      expect(editWait.blockingPids).toContain(itemLockHolder.pid);

      postOutcome = observeResult(
        store.postCharge({
          schoolId,
          actorUserId: userId,
          requestId: `it-edit-wins-post-${randomUUID()}`,
          studentId,
          feeStructureId,
          idempotencyKey: chargeIdempotencyKey,
          requestFingerprint: "edit-wins-fingerprint",
        }),
      );
      launchedOperations.push(postOutcome);
      const postWait = await waitForLockWaiter(
        editWait,
        feeStructureId,
        feeStructureLockQuery,
        "the actual charge-post operation waiting for the edited structure",
      );
      expect(postWait.blockingPids).toContain(editWait.pid);
    } catch (reason) {
      operationFailure = { reason };
    } finally {
      await releaseAndSettle(
        () => releaseItemLock.resolve(),
        itemLockTransactionOutcome,
        launchedOperations,
        operationFailure,
      );
    }

    if (!editOutcome) throw new Error("The fee-structure edit operation was not started.");
    const editResult = await editOutcome;
    expect(editResult.status).toBe("fulfilled");
    if (editResult.status !== "fulfilled") throw editResult.reason;

    if (!postOutcome) throw new Error("The charge-post operation was not started.");
    const postResult = await postOutcome;
    expect(postResult.status).toBe("fulfilled");
    if (postResult.status !== "fulfilled") throw postResult.reason;
    const posted = postResult.value;
    expect(posted?.structureName).toBe("Updated Term Fee");
    const expectedSnapshot = [
      { name: "Tuition Revised", amount: "1250.00" },
      { name: "Materials", amount: "275.00" },
    ];
    expect(posted?.items.map(({ name, amount }) => ({ name, amount }))).toEqual(expectedSnapshot);

    const persistedCharge = await prisma.studentFeeCharge.findFirstOrThrow({
      where: { schoolId, accountId, idempotencyKey: chargeIdempotencyKey },
      include: { items: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
    const expectedChargeSnapshot: ChargeSnapshot = {
      id: persistedCharge.id,
      structureName: "Updated Term Fee",
      totalAmount: "1525.00",
      idempotencyKey: chargeIdempotencyKey,
      items: expectedSnapshot,
    };
    const persistedSnapshot = persistedChargeSnapshot(persistedCharge);
    expect(persistedSnapshot).toEqual(expectedChargeSnapshot);
    expect(returnedChargeSnapshot(posted, chargeIdempotencyKey)).toEqual(expectedChargeSnapshot);
    const chargeCountBeforeReplay = await prisma.studentFeeCharge.count({
      where: { schoolId, accountId, idempotencyKey: chargeIdempotencyKey },
    });
    expect(chargeCountBeforeReplay).toBe(1);

    const replay = await store.postCharge({
      schoolId,
      actorUserId: userId,
      requestId: `it-edit-wins-replay-${randomUUID()}`,
      studentId,
      feeStructureId,
      idempotencyKey: chargeIdempotencyKey,
      requestFingerprint: "edit-wins-fingerprint",
    });
    expect(returnedChargeSnapshot(replay, chargeIdempotencyKey)).toEqual(persistedSnapshot);

    const snapshotAfterReplay = await prisma.studentFeeCharge.findUniqueOrThrow({
      where: { schoolId_id: { schoolId, id: persistedCharge.id } },
      include: { items: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
    expect(persistedChargeSnapshot(snapshotAfterReplay)).toEqual(persistedSnapshot);
    expect(
      await prisma.studentFeeCharge.count({
        where: { schoolId, accountId, idempotencyKey: chargeIdempotencyKey },
      }),
    ).toBe(chargeCountBeforeReplay);
  }, 30_000);

  it("charge posting wins: actual store post owns the structure lock before edit waits", async () => {
    onTestFailed(({ task }) => {
      testFailures.push(...(task.result?.errors ?? []));
    });
    const originalItems = [
      { name: "Tuition", amount: "1000.00" },
      { name: "Transport", amount: "200.00" },
    ];
    await resetStructure(originalItems);

    const chargeTableLockAcquired = deferred<TransactionIdentity>();
    const releaseChargeTableLock = deferred<void>();
    let chargeTableLockTransactionOutcome: Promise<OperationResult<void>> | null = null;
    let postOutcome: Promise<OperationResult<Awaited<ReturnType<typeof store.postCharge>>>> | null =
      null;
    let editOutcome: Promise<
      OperationResult<Awaited<ReturnType<typeof store.updateFeeStructure>>>
    > | null = null;
    const launchedOperations: Promise<unknown>[] = [];
    let operationFailure: { reason: unknown } | null = null;
    const chargeIdempotencyKey = `post-wins-${randomUUID()}`;

    try {
      chargeTableLockTransactionOutcome = observeResult(
        prisma.$transaction(
          async (tx) => {
            const [backend] = await tx.$queryRaw<Array<{ pid: number }>>`
          SELECT pg_backend_pid()::int AS pid, txid_current()
        `;
            await tx.$executeRaw`LOCK TABLE "student_fee_charges" IN SHARE MODE`;
            chargeTableLockAcquired.resolve(await getTransactionIdentity(backend.pid));
            await releaseChargeTableLock.promise;
          },
          { timeout: 25_000, maxWait: 10_000 },
        ),
      );
      const chargeTableLockHolder = await waitForLockAcquisition(
        chargeTableLockAcquired.promise,
        chargeTableLockTransactionOutcome,
        "The posting-wins table-lock transaction",
      );

      postOutcome = observeResult(
        store.postCharge({
          schoolId,
          actorUserId: userId,
          requestId: `it-post-wins-${randomUUID()}`,
          studentId,
          feeStructureId,
          idempotencyKey: chargeIdempotencyKey,
          requestFingerprint: "post-wins-fingerprint",
        }),
      );
      launchedOperations.push(postOutcome);

      const postWait = await waitForLockWaiter(
        chargeTableLockHolder,
        feeStructureId,
        (query) => /\bINSERT\s+INTO\s+"?student_fee_charges"?/i.test(query),
        "the actual charge-post operation inserting its charge",
      );
      expect(postWait.blockingPids).toContain(chargeTableLockHolder.pid);

      editOutcome = observeResult(
        store.updateFeeStructure({
          schoolId,
          actorUserId: userId,
          requestId: `it-post-wins-edit-${randomUUID()}`,
          feeStructureId,
          academicYearId: yearId,
          termId,
          classId,
          name: "Rejected Update",
          items: [{ name: "Tuition Revised", amount: "1250.00" }],
        }),
      );
      launchedOperations.push(editOutcome);
      const editWait = await waitForLockWaiter(
        postWait,
        feeStructureId,
        feeStructureLockQuery,
        "the actual fee-structure edit waiting for the posting transaction",
      );
      expect(editWait.blockingPids).toContain(postWait.pid);
    } catch (reason) {
      operationFailure = { reason };
    } finally {
      await releaseAndSettle(
        () => releaseChargeTableLock.resolve(),
        chargeTableLockTransactionOutcome,
        launchedOperations,
        operationFailure,
      );
    }

    if (!postOutcome) throw new Error("The charge-post operation was not started.");
    const postResult = await postOutcome;
    expect(postResult.status).toBe("fulfilled");
    if (postResult.status !== "fulfilled") throw postResult.reason;
    const posted = postResult.value;
    expect(posted).not.toBeNull();

    if (!editOutcome) throw new Error("The fee-structure edit operation was not started.");
    const editResult = await editOutcome;
    expect(editResult.status).toBe("rejected");
    if (editResult.status !== "rejected") {
      throw new Error("The actual fee-structure edit unexpectedly succeeded after charge posting.");
    }
    expect(editResult.reason).toMatchObject({ code: "STRUCTURE_HAS_CHARGES" });

    const expectedSnapshot = originalItems;
    const persistedCharge = await prisma.studentFeeCharge.findFirstOrThrow({
      where: { schoolId, accountId, idempotencyKey: chargeIdempotencyKey },
      include: { items: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
    const expectedChargeSnapshot: ChargeSnapshot = {
      id: persistedCharge.id,
      structureName: "Term Fee",
      totalAmount: "1200.00",
      idempotencyKey: chargeIdempotencyKey,
      items: expectedSnapshot,
    };
    const persistedSnapshot = persistedChargeSnapshot(persistedCharge);
    expect(persistedSnapshot).toEqual(expectedChargeSnapshot);
    expect(returnedChargeSnapshot(posted, chargeIdempotencyKey)).toEqual(expectedChargeSnapshot);
    const chargeCountBeforeReplay = await prisma.studentFeeCharge.count({
      where: { schoolId, accountId, idempotencyKey: chargeIdempotencyKey },
    });
    expect(chargeCountBeforeReplay).toBe(1);

    const structure = await prisma.feeStructure.findUniqueOrThrow({
      where: { schoolId_id: { schoolId, id: feeStructureId } },
      include: { items: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
    expect(structure.name).toBe("Term Fee");
    expect(
      structure.items.map((item) => ({ name: item.name, amount: item.amount.toFixed(2) })),
    ).toEqual(expectedSnapshot);

    const replay = await store.postCharge({
      schoolId,
      actorUserId: userId,
      requestId: `it-post-wins-replay-${randomUUID()}`,
      studentId,
      feeStructureId,
      idempotencyKey: chargeIdempotencyKey,
      requestFingerprint: "post-wins-fingerprint",
    });
    expect(returnedChargeSnapshot(replay, chargeIdempotencyKey)).toEqual(persistedSnapshot);

    const snapshotAfterReplay = await prisma.studentFeeCharge.findUniqueOrThrow({
      where: { schoolId_id: { schoolId, id: persistedCharge.id } },
      include: { items: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
    });
    expect(persistedChargeSnapshot(snapshotAfterReplay)).toEqual(persistedSnapshot);
    expect(
      await prisma.studentFeeCharge.count({
        where: { schoolId, accountId, idempotencyKey: chargeIdempotencyKey },
      }),
    ).toBe(chargeCountBeforeReplay);
  }, 30_000);
});
