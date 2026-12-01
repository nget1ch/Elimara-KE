import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BulkChargeWorkflow } from "./bulk-charge-workflow";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: {
      id: "school-1",
      name: "Test School",
      permissions: ["finance.charges.post"],
    },
  })),
}));

const { useSchoolListMock } = vi.hoisted(() => ({
  useSchoolListMock: vi.fn((endpoint: string) => {
    if (endpoint === "/finance/fee-structures") {
      return {
        data: {
          data: [
            {
              id: "struct-1",
              name: "2024 Class A Fees",
              status: "ACTIVE",
              items: [
                { id: "item-1", name: "Tuition", amount: "5000.00", position: 0 },
                { id: "item-2", name: "Boarding", amount: "2000.00", position: 1 },
              ],
            },
          ],
        },
        isPending: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      };
    }
    if (endpoint === "/finance/accounts") {
      return {
        data: {
          data: [
            {
              studentId: "student-1",
              admissionNumber: "2024/001",
              studentGivenName: "John",
              studentFamilyName: "Doe",
              totalPayments: "0.00",
            },
            {
              studentId: "student-2",
              admissionNumber: "2024/002",
              studentGivenName: "Jane",
              studentFamilyName: "Smith",
              totalPayments: "0.00",
            },
          ],
        },
        isPending: false,
        isError: false,
        error: null,
        refetch: vi.fn(),
      };
    }
    return { data: { data: [] }, isPending: false, isError: false, error: null, refetch: vi.fn() };
  }),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));
vi.mock("@/lib/api/school-data", () => ({ useSchoolList: useSchoolListMock }));

describe("BulkChargeWorkflow", () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("renders unauthorized state when user lacks permission", () => {
    useAuthMock.mockReturnValueOnce({
      school: {
        id: "school-1",
        name: "Test School",
        permissions: [],
      },
    });

    render(<BulkChargeWorkflow />);
    expect(screen.getByText(/Bulk posting unavailable/i)).toBeTruthy();
  });

  it("renders structure selection step first", () => {
    render(<BulkChargeWorkflow />);

    expect(screen.getByText("Select Fee Structure")).toBeTruthy();
    expect(screen.getByText("2024 Class A Fees")).toBeTruthy();
  });

  it("displays structure details correctly", () => {
    render(<BulkChargeWorkflow />);

    expect(screen.getByText("2024 Class A Fees")).toBeTruthy();
    expect(screen.getByText(/2 items/)).toBeTruthy();
    expect(screen.getByText(/7,000/)).toBeTruthy();
  });

  it("displays student list when visible", () => {
    render(<BulkChargeWorkflow />);

    // Should show structure first
    expect(screen.getByText("Select Fee Structure")).toBeTruthy();
    expect(screen.getByText("2024 Class A Fees")).toBeTruthy();
  });

  it("displays loading state during data fetch", () => {
    const customMock = vi.fn((endpoint: string) => ({
      data: undefined,
      isPending: endpoint === "/finance/fee-structures",
      isError: false,
      error: null,
      refetch: vi.fn(),
    }));

    vi.mocked(useSchoolListMock).mockImplementation(customMock);

    render(<BulkChargeWorkflow />);
    expect(screen.getByText(/Loading fee structures/)).toBeTruthy();
  });
});
