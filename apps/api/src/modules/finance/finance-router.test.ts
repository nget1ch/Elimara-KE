import { randomUUID } from "node:crypto";
import {
  type FeeStructureRecord,
  type FinanceStore,
  FinanceStoreError,
  type FinancialAccountSummary,
  type FinancialChargeRecord,
  type FinancialPaymentRecord,
} from "@elimara/database";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../../app.js";
import { parseEnvironment } from "../../config/env.js";
import { AuthService } from "../identity/auth-service.js";
import type { PasswordHasher } from "../identity/identity-store.js";
import { FakeIdentityStore } from "../identity/test-support/fake-identity-store.js";
import { createMockPrismaForPortalTests } from "../portal-entitlements/test-support/mock-prisma-for-portal-tests.js";
import { FinanceService } from "./finance-service.js";

const config = parseEnvironment({
  NODE_ENV: "test",
  LOG_LEVEL: "silent",
  DATABASE_URL: "postgresql://elimara:local-placeholder@localhost:5432/elimara",
  RATE_LIMIT_HMAC_KEY: "replace-with-at-least-32-random-characters",
  PLATFORM_MFA_ENCRYPTION_KEY: "a1".repeat(32),
});
const schoolAId = "f7c03023-6909-4ca9-81d7-b7e9e66b4ca5";
const schoolBId = "a0abdb4a-0b26-47a8-9bd7-0dc77b34e300";
const userId = "user-a";
const studentId = "bb6500e4-a341-4c79-a69b-55a6ca990001";
const paymentPermission = "finance.payments.record";
const hasher: PasswordHasher = {
  hash: async (password) => `hash:${password}`,
  verify: async (hash, password) => hash === `hash:${password}`,
};

function setup(permissions: string[] = [paymentPermission]) {
  const identityStore = new FakeIdentityStore();
  identityStore.users.set(userId, {
    id: userId,
    email: "staff@school-a.test",
    passwordHash: "hash:Correct Horse Battery Staple",
    status: "ACTIVE",
  });
  identityStore.schools.set(schoolAId, {
    userId,
    access: { id: schoolAId, name: "Elimara Academy", permissions },
  });
  const paymentRequests = new Map<
    string,
    { fingerprint: string; record: FinancialPaymentRecord }
  >();
  const chargeRequests = new Map<
    string,
    { fingerprint: string; record: FinancialChargeRecord }
  >();
  const chargeQueries: Array<{ schoolId: string; studentId: string; query: Parameters<FinanceStore["listCharges"]>[2] }> = [];
  const paymentQueries: Array<{ schoolId: string; studentId: string; query: Parameters<FinanceStore["listPayments"]>[2] }> = [];
  let paymentWriteCount = 0;
  const accountQueries: Array<{
    schoolId: string;
    query: Parameters<FinanceStore["listAccounts"]>[1];
  }> = [];
  const feeStructureReads: string[] = [];
  const feeStructureCreates: Array<Parameters<FinanceStore["createFeeStructure"]>[0]> = [];
  const feeStructureDeactivations: string[] = [];
  const feeStructureUpdates: Array<Parameters<FinanceStore["updateFeeStructure"]>[0]> = [];
  let feeStructureEditLocked = false;
  const emptyPage = async () => ({ items: [], total: 0 });
  const store: FinanceStore = {
    listFeeStructures: async (schoolId) => {
      feeStructureReads.push(schoolId);
      return emptyPage();
    },
    createFeeStructure: async (input) => {
      feeStructureCreates.push(input);
      const record: FeeStructureRecord = {
        id: randomUUID(),
        academicYearId: input.academicYearId,
        termId: input.termId,
        classId: input.classId,
        name: input.name,
        status: "ACTIVE",
        editable: true,
        postedChargeCount: 0,
        createdAt: new Date("2026-10-19T12:00:00.000Z"),
        items: input.items.map((item, position) => ({
          id: randomUUID(),
          name: item.name,
          amount: item.amount,
          position,
        })),
      };
      return record;
    },
    deactivateFeeStructure: async (input) => {
      feeStructureDeactivations.push(input.feeStructureId);
      return true;
    },
    updateFeeStructure: async (input) => {
      if (input.schoolId !== schoolAId) return null;
      if (feeStructureEditLocked) {
        throw new FinanceStoreError(
          "STRUCTURE_HAS_CHARGES",
          "Fee structures with posted charges cannot be edited.",
        );
      }
      feeStructureUpdates.push(input);
      const record: FeeStructureRecord = {
        id: input.feeStructureId,
        academicYearId: input.academicYearId,
        termId: input.termId,
        classId: input.classId,
        name: input.name,
        status: "ACTIVE",
        editable: true,
        postedChargeCount: 0,
        createdAt: new Date("2026-10-19T12:00:00.000Z"),
        items: input.items.map((item, position) => ({
          id: randomUUID(),
          name: item.name,
          amount: item.amount,
          position,
        })),
      };
      return record;
    },
    getAccountSummary: async (accountSchoolId, studentId) => {
      if (accountSchoolId !== schoolAId) return null;
      const account: FinancialAccountSummary = {
        accountId: "account-a",
        studentId,
        admissionNumber: "2026/001",
        studentGivenName: "Amina",
        studentFamilyName: "Otieno",
        totalCharges: "100.00",
        totalChargeReversals: "0.00",
        totalPayments: "40.00",
        totalRefunds: "0.00",
        totalDebits: "0.00",
        totalCredits: "0.00",
        totalAllocated: "40.00",
        totalAllocationReversals: "0.00",
        outstandingCharges: "60.00",
        unappliedCredit: "0.00",
        balanceDue: "60.00",
        netBalance: "60.00",
        createdAt: new Date("2026-10-19T12:00:00.000Z"),
      };
      return account;
    },
    listAccounts: async (accountSchoolId, query) => {
      accountQueries.push({ schoolId: accountSchoolId, query });
      return emptyPage();
    },
    listCharges: async (chargeSchoolId, studentId, query) => {
      if (chargeSchoolId !== schoolAId) return null;
      chargeQueries.push({ schoolId: chargeSchoolId, studentId, query });
      return { items: [], total: 0 };
    },
    postCharge: async (input) => {
      const prior = chargeRequests.get(input.idempotencyKey);
      if (prior) {
        if (prior.fingerprint !== input.requestFingerprint) {
          throw new FinanceStoreError(
            "IDEMPOTENCY_CONFLICT",
            "This idempotency key was used for different charge data.",
          );
        }
        return prior.record;
      }
      const record: FinancialChargeRecord = {
        id: randomUUID(),
        studentId: input.studentId,
        feeStructureId: input.feeStructureId,
        structureName: "Term 1 fees",
        totalAmount: "100.00",
        allocatedAmount: "0.00",
        allocationReversedAmount: "0.00",
        outstandingAmount: "100.00",
        reversed: false,
        createdAt: new Date("2026-10-19T12:00:00.000Z"),
        items: [{ id: randomUUID(), name: "Tuition", amount: "100.00", position: 0 }],
      };
      chargeRequests.set(input.idempotencyKey, {
        fingerprint: input.requestFingerprint,
        record,
      });
      return record;
    },
    listPayments: async (paymentSchoolId, studentId, query) => {
      if (paymentSchoolId !== schoolAId) return null;
      paymentQueries.push({ schoolId: paymentSchoolId, studentId, query });
      return { items: [], total: 0 };
    },
    recordPayment: async (input) => {
      const prior = paymentRequests.get(input.idempotencyKey);
      if (prior) {
        if (prior.fingerprint !== input.requestFingerprint) {
          throw new FinanceStoreError(
            "IDEMPOTENCY_CONFLICT",
            "This idempotency key was used for different payment data.",
          );
        }
        return prior.record;
      }
      paymentWriteCount += 1;
      const record: FinancialPaymentRecord = {
        id: randomUUID(),
        studentId: input.studentId,
        amount: input.amount,
        method: input.method,
        reference: input.reference ?? null,
        receivedAt: new Date("2026-10-19T12:00:00.000Z"),
        receiptId: randomUUID(),
        allocatedAmount: "0.00",
        allocationReversedAmount: "0.00",
        refundedAmount: "0.00",
        unappliedAmount: input.amount,
      };
      paymentRequests.set(input.idempotencyKey, {
        fingerprint: input.requestFingerprint,
        record,
      });
      return record;
    },
    allocatePayment: async () => null,
    reverseAllocation: async () => null,
    reverseCharge: async () => null,
    createAdjustment: async () => null,
    refundPayment: async () => null,
    reconcilePayment: async () => null,
    listReconciliationExceptions: emptyPage,
    getReceipt: async (receiptSchoolId, receiptId) => {
      if (receiptSchoolId !== schoolAId) return null;
      for (const request of paymentRequests.values()) {
        if (request.record.receiptId === receiptId) return request.record;
      }
      return null;
    },
    getReport: async () => ({
      from: "2026-10-19",
      to: "2026-10-19",
      paymentsReceived: "0.00",
      paymentCount: 0,
      chargeCount: 0,
      outstandingCharges: "0.00",
      unappliedCredit: "0.00",
      reconciliationExceptionCount: 0,
      feesBilled: "0.00",
      feesCollected: "0.00",
      collectionRate: "0.0%",
      todayCollections: "0.00",
      todayPaymentCount: 0,
      studentsWithBalanceCount: 0,
      activeExceptionCount: 0,
    }),
  };
  const authService = new AuthService(identityStore, hasher, config);
  const app = createApp(config, {
    authService,
    financeService: new FinanceService(store),
    prisma: createMockPrismaForPortalTests(),
    checkDatabase: async () => {},
  });
  return {
    app,
    identityStore,
    accountQueries,
    chargeQueries,
    paymentQueries,
    feeStructureReads,
    feeStructureCreates,
    feeStructureDeactivations,
    feeStructureUpdates,
    lockFeeStructureEditing() {
      feeStructureEditLocked = true;
    },
    get paymentWriteCount() {
      return paymentWriteCount;
    },
  };
}

async function login(app: ReturnType<typeof createApp>) {
  const agent = request.agent(app);
  const response = await agent.post("/api/v1/auth/login").send({
    email: "staff@school-a.test",
    password: "Correct Horse Battery Staple",
  });
  const csrfCookie = (response.headers["set-cookie"] as string[]).find((cookie) =>
    cookie.startsWith(`${config.CSRF_COOKIE_NAME}=`),
  );
  if (!csrfCookie) throw new Error("Login response did not set a CSRF cookie.");
  const csrfToken = csrfCookie.split(";")[0]?.split("=")[1];
  if (!csrfToken) throw new Error("CSRF cookie did not contain a token.");
  return { agent, csrfToken };
}

describe("finance API", () => {
  it("authenticates, authorizes and scopes student-account searches", async () => {
    const anonymous = setup(["finance.accounts.read"]);
    expect(
      (
        await request(anonymous.app).get(
          `/api/v1/schools/${schoolAId}/finance/accounts?search=adm`,
        )
      ).status,
    ).toBe(401);

    const denied = setup();
    const deniedLogin = await login(denied.app);
    expect(
      (
        await deniedLogin.agent.get(
          `/api/v1/schools/${schoolAId}/finance/accounts?search=adm`,
        )
      ).status,
    ).toBe(403);

    const authorized = setup(["finance.accounts.read"]);
    const authorizedLogin = await login(authorized.app);
    const result = await authorizedLogin.agent
      .get(`/api/v1/schools/${schoolAId}/finance/accounts`)
      .query({ limit: 5, offset: 2, search: "  adm-12  " });
    expect(result.status).toBe(200);
    expect(authorized.accountQueries).toEqual([
      { schoolId: schoolAId, query: { limit: 5, offset: 2, search: "adm-12" } },
    ]);

    const foreignSchool = await authorizedLogin.agent.get(
      `/api/v1/schools/${schoolBId}/finance/accounts?search=adm`,
    );
    expect(foreignSchool.status).toBe(404);
  });

  it("accepts empty account search but limits it to the accounts endpoint", async () => {
    const fixture = setup(["finance.accounts.read", "finance.fees.read"]);
    const { agent } = await login(fixture.app);

    const emptySearch = await agent
      .get(`/api/v1/schools/${schoolAId}/finance/accounts`)
      .query({ search: "   " });
    expect(emptySearch.status).toBe(200);
    expect(fixture.accountQueries[0]?.query).toEqual({
      limit: 25,
      offset: 0,
      search: "",
    });

    const tooLong = await agent
      .get(`/api/v1/schools/${schoolAId}/finance/accounts`)
      .query({ search: "x".repeat(101) });
    expect(tooLong.status).toBe(400);

    const maximumLength = await agent
      .get(`/api/v1/schools/${schoolAId}/finance/accounts`)
      .query({ search: "x".repeat(100) });
    expect(maximumLength.status).toBe(200);
    expect(fixture.accountQueries[1]?.query.search).toHaveLength(100);

    const otherFinanceEndpoint = await agent.get(
      `/api/v1/schools/${schoolAId}/finance/fee-structures?search=x`,
    );
    expect(otherFinanceEndpoint.status).toBe(400);
    expect(fixture.accountQueries).toHaveLength(2);
  });

  it("creates, lists and deactivates fee structures with the existing permissions", async () => {
    const fixture = setup(["finance.fees.read", "finance.fees.manage"]);
    const { agent, csrfToken } = await login(fixture.app);
    const academicYearId = randomUUID();
    const termId = randomUUID();
    const classId = randomUUID();

    const create = await agent
      .post(`/api/v1/schools/${schoolAId}/finance/fee-structures`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        academicYearId,
        termId,
        classId,
        name: "Grade 4 Annual",
        items: [{ name: "Tuition", amount: "1200.00" }],
      });
    expect(create.status).toBe(201);
    expect(create.body.data.status).toBe("ACTIVE");
    expect(fixture.feeStructureCreates).toHaveLength(1);
    expect(fixture.feeStructureCreates[0]).toMatchObject({
      schoolId: schoolAId,
      academicYearId,
      termId,
      classId,
      name: "Grade 4 Annual",
    });

    const list = await agent
      .get(`/api/v1/schools/${schoolAId}/finance/fee-structures`)
      .query({ limit: 25, offset: 0 });
    expect(list.status).toBe(200);
    expect(fixture.feeStructureReads).toEqual([schoolAId]);

    const feeStructureId = create.body.data.id;
    const deactivate = await agent
      .post(
        `/api/v1/schools/${schoolAId}/finance/fee-structures/${feeStructureId}/deactivate`,
      )
      .set("X-CSRF-Token", csrfToken);
    expect(deactivate.status).toBe(204);
    expect(fixture.feeStructureDeactivations).toEqual([feeStructureId]);
  });

  it("edits an editable fee structure only with finance.fees.manage", async () => {
    const fixture = setup(["finance.fees.manage"]);
    const { agent, csrfToken } = await login(fixture.app);
    const feeStructureId = randomUUID();

    const result = await agent
      .patch(`/api/v1/schools/${schoolAId}/finance/fee-structures/${feeStructureId}`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        academicYearId: randomUUID(),
        termId: randomUUID(),
        classId: randomUUID(),
        name: "Updated fee structure",
        items: [{ name: "Tuition", amount: "1500.00" }],
      });

    expect(result.status).toBe(200);
    expect(result.body.data.editable).toBe(true);
    expect(fixture.feeStructureUpdates).toHaveLength(1);
  });

  it("rejects fee structure edits across schools", async () => {
    const fixture = setup(["finance.fees.manage"]);
    const { agent, csrfToken } = await login(fixture.app);
    const feeStructureId = randomUUID();

    const result = await agent
      .patch(`/api/v1/schools/${schoolBId}/finance/fee-structures/${feeStructureId}`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        academicYearId: randomUUID(),
        termId: randomUUID(),
        classId: randomUUID(),
        name: "Foreign structure",
        items: [{ name: "Tuition", amount: "1500.00" }],
      });

    expect(result.status).toBe(404);
    expect(fixture.feeStructureUpdates).toHaveLength(0);
  });

  it("rejects editing when posted charges exist", async () => {
    const fixture = setup(["finance.fees.manage"]);
    const { agent, csrfToken } = await login(fixture.app);
    const feeStructureId = randomUUID();

    fixture.lockFeeStructureEditing();
    const result = await agent
      .patch(`/api/v1/schools/${schoolAId}/finance/fee-structures/${feeStructureId}`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        academicYearId: randomUUID(),
        termId: randomUUID(),
        classId: randomUUID(),
        name: "Locked structure",
        items: [{ name: "Tuition", amount: "1500.00" }],
      });
    expect(result.status).toBe(409);
    expect(result.body.error.code).toBe("STRUCTURE_HAS_CHARGES");
  });

  it("rejects duplicate names for fee structure edits", async () => {
    const fixture = setup(["finance.fees.manage"]);
    const { agent, csrfToken } = await login(fixture.app);
    const feeStructureId = randomUUID();
    const duplicate = await agent
      .patch(`/api/v1/schools/${schoolAId}/finance/fee-structures/${feeStructureId}`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        academicYearId: randomUUID(),
        termId: randomUUID(),
        classId: randomUUID(),
        name: "Grade 4",
        items: [
          { name: "Tuition", amount: "1500.00" },
          { name: " tuition ", amount: "200.00" },
        ],
      });
    expect(duplicate.status).toBe(400);
    expect(fixture.feeStructureUpdates).toHaveLength(0);
  });

  it("rejects duplicate normalized fee item names at the API boundary", async () => {
    const fixture = setup(["finance.fees.manage"]);
    const { agent, csrfToken } = await login(fixture.app);

    const result = await agent
      .post(`/api/v1/schools/${schoolAId}/finance/fee-structures`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        academicYearId: randomUUID(),
        termId: randomUUID(),
        classId: randomUUID(),
        name: "Grade 4 Annual",
        items: [
          { name: "Tuition", amount: "1200.00" },
          { name: " tuition ", amount: "300.00" },
        ],
      });

    expect(result.status).toBe(400);
    expect(result.body.error.code).toBe("VALIDATION_FAILED");
    expect(fixture.feeStructureCreates).toHaveLength(0);
  });

  it("denies fee structure creation and deactivation without finance.fees.manage", async () => {
    const fixture = setup(["finance.fees.read"]);
    const { agent, csrfToken } = await login(fixture.app);
    const feeStructureId = randomUUID();

    const create = await agent
      .post(`/api/v1/schools/${schoolAId}/finance/fee-structures`)
      .set("X-CSRF-Token", csrfToken)
      .send({
        academicYearId: randomUUID(),
        termId: randomUUID(),
        classId: randomUUID(),
        name: "Grade 4 Annual",
        items: [{ name: "Tuition", amount: "1200.00" }],
      });
    expect(create.status).toBe(403);

    const deactivate = await agent
      .post(
        `/api/v1/schools/${schoolAId}/finance/fee-structures/${feeStructureId}/deactivate`,
      )
      .set("X-CSRF-Token", csrfToken);
    expect(deactivate.status).toBe(403);
    expect(fixture.feeStructureCreates).toHaveLength(0);
    expect(fixture.feeStructureDeactivations).toHaveLength(0);
  });

  it("returns account balances and paginated charge/payment history within one school", async () => {
    const fixture = setup(["finance.accounts.read", "finance.payments.read"]);
    const { agent } = await login(fixture.app);

    const account = await agent.get(
      `/api/v1/schools/${schoolAId}/students/${studentId}/finance/account`,
    );
    expect(account.status).toBe(200);
    expect(account.body.data).toMatchObject({
      outstandingCharges: "60.00",
      balanceDue: "60.00",
      unappliedCredit: "0.00",
    });

    const charges = await agent
      .get(`/api/v1/schools/${schoolAId}/students/${studentId}/finance/charges`)
      .query({ limit: 10, offset: 5 });
    expect(charges.status).toBe(200);
    expect(charges.body.meta).toMatchObject({ limit: 10, offset: 5, total: 0 });
    expect(fixture.chargeQueries).toEqual([
      { schoolId: schoolAId, studentId, query: { limit: 10, offset: 5 } },
    ]);

    const payments = await agent
      .get(`/api/v1/schools/${schoolAId}/students/${studentId}/finance/payments`)
      .query({ limit: 10, offset: 5 });
    expect(payments.status).toBe(200);
    expect(payments.body.meta).toMatchObject({ limit: 10, offset: 5, total: 0 });
    expect(fixture.paymentQueries).toEqual([
      { schoolId: schoolAId, studentId, query: { limit: 10, offset: 5 } },
    ]);
  });

  it("posts a charge once under an idempotency key and rejects changed replay data", async () => {
    const fixture = setup(["finance.charges.post"]);
    const { agent, csrfToken } = await login(fixture.app);
    const feeStructureId = randomUUID();
    const path = `/api/v1/schools/${schoolAId}/students/${studentId}/finance/charges`;
    const post = (structureId: string) =>
      agent
        .post(path)
        .set("X-CSRF-Token", csrfToken)
        .set("Idempotency-Key", "charge-retry-1")
        .send({ feeStructureId: structureId });

    const first = await post(feeStructureId);
    const replay = await post(feeStructureId);
    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(replay.body.data.id).toBe(first.body.data.id);

    const conflict = await post(randomUUID());
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
  });

  it("denies cross-school charge and account reads", async () => {
    const fixture = setup(["finance.accounts.read", "finance.charges.post"]);
    const { agent, csrfToken } = await login(fixture.app);
    const feeStructureId = randomUUID();

    const account = await agent.get(
      `/api/v1/schools/${schoolBId}/students/${studentId}/finance/account`,
    );
    expect(account.status).toBe(404);

    const charge = await agent
      .post(`/api/v1/schools/${schoolBId}/students/${studentId}/finance/charges`)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", "foreign-charge")
      .send({ feeStructureId });
    expect(charge.status).toBe(404);
  });

  it("requires authentication, a specific permission, and authorized school context", async () => {
    const anonymous = setup();
    expect(
      (await request(anonymous.app).get(`/api/v1/schools/${schoolAId}/finance/fee-structures`))
        .status,
    ).toBe(401);

    const denied = setup(["finance.accounts.read"]);
    const deniedLogin = await login(denied.app);
    const deniedResponse = await deniedLogin.agent
      .post(`/api/v1/schools/${schoolAId}/students/${studentId}/finance/payments`)
      .set("X-CSRF-Token", deniedLogin.csrfToken)
      .set("Idempotency-Key", "payment-1")
      .send({ amount: "10.00", method: "CASH" });
    expect(deniedResponse.status).toBe(403);

    const authorized = setup();
    const authorizedLogin = await login(authorized.app);
    const foreignSchool = await authorizedLogin.agent
      .post(`/api/v1/schools/${schoolBId}/students/${studentId}/finance/payments`)
      .set("X-CSRF-Token", authorizedLogin.csrfToken)
      .set("Idempotency-Key", "payment-1")
      .send({ amount: "10.00", method: "CASH" });
    expect(foreignSchool.status).toBe(404);
    expect(foreignSchool.body.error.code).toBe("SCHOOL_NOT_FOUND");
  });

  it("requires an idempotency key and rejects client-supplied tenant fields", async () => {
    const { app } = setup();
    const { agent, csrfToken } = await login(app);
    const path = `/api/v1/schools/${schoolAId}/students/${studentId}/finance/payments`;

    const missingKey = await agent
      .post(path)
      .set("X-CSRF-Token", csrfToken)
      .send({ amount: "10.00", method: "CASH" });
    expect(missingKey.status).toBe(400);
    expect(missingKey.body.error.code).toBe("IDEMPOTENCY_KEY_REQUIRED");

    const forgedSchool = await agent
      .post(path)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", "payment-1")
      .send({ amount: "10.00", method: "CASH", schoolId: schoolBId });
    expect(forgedSchool.status).toBe(400);
    expect(forgedSchool.body.error.code).toBe("VALIDATION_FAILED");
  });

  it("retrieves the receipt created by a recorded payment and denies it across schools", async () => {
    const fixture = setup(["finance.payments.record", "finance.receipts.read"]);
    const { agent, csrfToken } = await login(fixture.app);
    const paymentPath = `/api/v1/schools/${schoolAId}/students/${studentId}/finance/payments`;

    const recorded = await agent
      .post(paymentPath)
      .set("X-CSRF-Token", csrfToken)
      .set("Idempotency-Key", "receipt-payment-1")
      .send({ amount: "10.00", method: "CASH" });
    expect(recorded.status).toBe(201);

    const receiptId = recorded.body.data.receiptId;
    const receipt = await agent.get(
      `/api/v1/schools/${schoolAId}/finance/receipts/${receiptId}`,
    );
    expect(receipt.status).toBe(200);
    expect(receipt.body.data).toMatchObject({
      id: recorded.body.data.id,
      studentId,
      amount: "10.00",
      receiptId,
    });

    const foreign = await agent.get(
      `/api/v1/schools/${schoolBId}/finance/receipts/${receiptId}`,
    );
    expect(foreign.status).toBe(404);
  });

  it("replays identical payment requests and rejects reuse with a different payload", async () => {
    const fixture = setup();
    const { app } = fixture;
    const { agent, csrfToken } = await login(app);
    const path = `/api/v1/schools/${schoolAId}/students/${studentId}/finance/payments`;
    const postPayment = (amount: string) =>
      agent
        .post(path)
        .set("X-CSRF-Token", csrfToken)
        .set("Idempotency-Key", "payment-retry-1")
        .send({ amount, method: "CASH" });

    const [first, replay] = await Promise.all([postPayment("10.00"), postPayment("10.00")]);
    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(replay.body.data.id).toBe(first.body.data.id);
    expect(fixture.paymentWriteCount).toBe(1);

    const conflict = await postPayment("12.00");
    expect(conflict.status).toBe(409);
    expect(conflict.body.error.code).toBe("IDEMPOTENCY_CONFLICT");
    expect(fixture.paymentWriteCount).toBe(1);
  });

  it("returns all eight dashboard KPIs on the finance report summary endpoint", async () => {
    const fixture = setup(["finance.reports.read"]);
    const { app } = fixture;
    const { agent } = await login(app);

    const response = await agent.get(
      `/api/v1/schools/${schoolAId}/finance/reports/summary?from=2026-10-01&to=2026-10-31`,
    );

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual(
      expect.objectContaining({
        from: "2026-10-19",
        to: "2026-10-19",
        paymentsReceived: "0.00",
        paymentCount: 0,
        chargeCount: 0,
        outstandingCharges: "0.00",
        unappliedCredit: "0.00",
        reconciliationExceptionCount: 0,
        feesBilled: "0.00",
        feesCollected: "0.00",
        collectionRate: "0.0%",
        todayCollections: "0.00",
        todayPaymentCount: 0,
        studentsWithBalanceCount: 0,
        activeExceptionCount: 0,
      }),
    );
  });
});
