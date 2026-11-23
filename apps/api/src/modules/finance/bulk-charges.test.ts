import { randomUUID } from "node:crypto";
import { describe, it, expect } from "vitest";
import type { BulkPostChargeResult, FinanceStore, FinancialChargeRecord } from "@elimara/database";
import { FinanceService } from "./finance-service.js";

describe("bulk charge posting", () => {
  it("collects results from multiple charge posts", async () => {
    const schoolId = randomUUID();
    const studentId1 = randomUUID();
    const studentId2 = randomUUID();
    const feeStructureId = randomUUID();

    const bulkResults: BulkPostChargeResult[] = [];
    const store: FinanceStore = {
      bulkPostCharges: async (input) => {
        const results: BulkPostChargeResult[] = [];
        for (const studentId of input.studentIds) {
          if (studentId === "invalid-student") {
            results.push({
              studentId,
              success: false,
              error: "Student not found",
            });
          } else {
            const charge: FinancialChargeRecord = {
              id: randomUUID(),
              studentId,
              feeStructureId: input.feeStructureId,
              structureName: "Test Structure",
              totalAmount: "5000.00",
              allocatedAmount: "0.00",
              allocationReversedAmount: "0.00",
              outstandingAmount: "5000.00",
              reversed: false,
              createdAt: new Date(),
              items: [{ id: randomUUID(), name: "Tuition", amount: "5000.00", position: 0 }],
            };
            results.push({
              studentId,
              success: true,
              charge,
            });
          }
        }
        return results;
      },
      // Stub out all other methods
      listFeeStructures: async () => ({ items: [], total: 0 }),
      createFeeStructure: async () => ({
        id: "",
        name: "",
        academicYearId: "",
        termId: "",
        classId: "",
        status: "ACTIVE",
        editable: false,
        postedChargeCount: 0,
        createdAt: new Date(),
        items: [],
      }),
      updateFeeStructure: async () => null,
      deactivateFeeStructure: async () => false,
      getAccountSummary: async () => null,
      listAccounts: async () => ({ items: [], total: 0 }),
      listCharges: async () => null,
      postCharge: async () => null,
      listPayments: async () => null,
      recordPayment: async () => null,
      allocatePayment: async () => null,
      reverseAllocation: async () => null,
      reverseCharge: async () => null,
      createAdjustment: async () => null,
      refundPayment: async () => null,
      reconcilePayment: async () => null,
      listReconciliationExceptions: async () => ({ items: [], total: 0 }),
      getReceipt: async () => null,
      listReceipts: async () => ({ items: [], total: 0 }),
      getReport: async () => ({
        from: "",
        to: "",
        paymentsReceived: "0.00",
        paymentCount: 0,
        chargeCount: 0,
        outstandingCharges: "0.00",
        unappliedCredit: "0.00",
        reconciliationExceptionCount: 0,
      }),
    };

    const service = new FinanceService(store);

    const results = await service.bulkPostCharges({
      schoolId,
      actorUserId: "actor-1",
      requestId: "req-1",
      feeStructureId,
      studentIds: [studentId1, studentId2, "invalid-student"],
    });

    expect(results).toHaveLength(3);
    expect(results[0].success).toBe(true);
    expect(results[0].charge?.totalAmount).toBe("5000.00");
    expect(results[1].success).toBe(true);
    expect(results[2].success).toBe(false);
    expect(results[2].error).toBe("Student not found");
  });

  it("delegates to store's bulkPostCharges method", async () => {
    const schoolId = randomUUID();
    const feeStructureId = randomUUID();
    const studentIds = [randomUUID(), randomUUID()];

    let capturedInput;
    const store: Partial<FinanceStore> = {
      bulkPostCharges: async (input) => {
        capturedInput = input;
        return [];
      },
    };

    const service = new FinanceService(store as FinanceStore);

    await service.bulkPostCharges({
      schoolId,
      actorUserId: "actor-1",
      requestId: "req-1",
      feeStructureId,
      studentIds,
    });

    expect(capturedInput).toEqual({
      schoolId,
      actorUserId: "actor-1",
      requestId: "req-1",
      feeStructureId,
      studentIds,
    });
  });
});
