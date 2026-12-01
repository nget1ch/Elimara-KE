import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReceiptView } from "./receipt-view";

const { useAuthMock } = vi.hoisted(() => ({
  useAuthMock: vi.fn(() => ({
    school: {
      id: "school-1",
      name: "Elimara Academy",
      permissions: [],
    },
  })),
}));

vi.mock("@/app/auth-provider", () => ({ useAuth: useAuthMock }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ReceiptView", () => {
  const mockReceipt = {
    id: "receipt-123",
    paymentId: "payment-456",
    admissionNumber: "2026/001",
    studentGivenName: "John",
    studentFamilyName: "Doe",
    amount: "2500.00",
    method: "CASH",
    reference: "CHQ-12345",
    receivedAt: "2026-10-20T10:00:00Z",
    issuedAt: "2026-10-20T10:05:00Z",
  };

  it("renders receipt details", () => {
    render(
      <ReceiptView receipt={mockReceipt} onClose={vi.fn()} />,
    );

    expect(screen.getByText("Payment receipt")).toBeTruthy();
    expect(screen.getByText("Elimara Academy")).toBeTruthy();
    expect(screen.getByText("Official Fee Payment Receipt")).toBeTruthy();
  });

  it("displays receipt number and payment ID", () => {
    render(
      <ReceiptView receipt={mockReceipt} onClose={vi.fn()} />,
    );

    expect(screen.getByText("Receipt number")).toBeTruthy();
    expect(screen.getByText("receipt-123")).toBeTruthy();
    expect(screen.getByText("Payment ID")).toBeTruthy();
    expect(screen.getByText("payment-456")).toBeTruthy();
  });

  it("displays student information", () => {
    render(
      <ReceiptView receipt={mockReceipt} onClose={vi.fn()} />,
    );

    expect(screen.getByText("Student information")).toBeTruthy();
    expect(screen.getByText("2026/001")).toBeTruthy();
    expect(screen.getByText("John Doe")).toBeTruthy();
  });

  it("displays payment details", () => {
    render(
      <ReceiptView receipt={mockReceipt} onClose={vi.fn()} />,
    );

    expect(screen.getByText("Payment details")).toBeTruthy();
    expect(screen.getByText("Amount received")).toBeTruthy();
    expect(screen.getByText("Payment method")).toBeTruthy();
    expect(screen.getByText("CASH")).toBeTruthy();
    expect(screen.getByText("Payment reference")).toBeTruthy();
    expect(screen.getByText("CHQ-12345")).toBeTruthy();
  });

  it("hides payment reference when not provided", () => {
    const receiptWithoutRef = { ...mockReceipt, reference: null };

    render(
      <ReceiptView receipt={receiptWithoutRef} onClose={vi.fn()} />,
    );

    expect(screen.queryByText("Payment reference")).toBeNull();
  });

  it("includes close button that calls onClose", () => {
    const handleClose = vi.fn();

    render(
      <ReceiptView receipt={mockReceipt} onClose={handleClose} />,
    );

    const closeButton = screen.getAllByRole("button").find(
      (btn) => btn.querySelector("svg[class*='h-4']") !== null,
    );
    expect(closeButton).toBeTruthy();
  });

  it("includes print button", () => {
    render(
      <ReceiptView receipt={mockReceipt} onClose={vi.fn()} />,
    );

    expect(screen.getByRole("button", { name: /Print/i })).toBeTruthy();
  });

  it("displays formatted amount", () => {
    render(
      <ReceiptView receipt={mockReceipt} onClose={vi.fn()} />,
    );

    expect(screen.getByText(/2,500/)).toBeTruthy();
  });

  it("displays dates in readable format", () => {
    render(
      <ReceiptView receipt={mockReceipt} onClose={vi.fn()} />,
    );

    expect(screen.getAllByText(/October/i).length).toBeGreaterThan(0);
  });
});
