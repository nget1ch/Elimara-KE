import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ParentChildFeesSection } from "./parent-child-fees-section";

afterEach(cleanup);

describe("ParentChildFeesSection", () => {
  it("keeps child financial information unavailable and exposes no finance actions", () => {
    render(<ParentChildFeesSection linkedChildren={null} />);

    expect(
      screen.getByRole("heading", { name: "Child fees and payment history", level: 2 }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Child fee information unavailable" })).toBeTruthy();
    expect(screen.getByText(/no school-wide accounts are shown/i)).toBeTruthy();
    expect(screen.getByText(/not an empty account/i)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("associates supplied balance and history with only its authorized child", () => {
    render(
      <ParentChildFeesSection
        linkedChildren={[
          {
            childKey: "child-example",
            childName: "Example Child",
            fees: {
              state: "available",
              balanceDue: "1200.00",
              currency: "KES",
              charges: [
                {
                  key: "charge-example",
                  description: "Example tuition charge",
                  postedAt: "2026-10-01",
                  amount: "1500.00",
                  outstandingAmount: "1200.00",
                  currency: "KES",
                },
              ],
              payments: [
                {
                  key: "payment-example",
                  receivedAt: "2026-10-15",
                  amount: "300.00",
                  method: "CASH",
                  currency: "KES",
                },
              ],
            },
          },
        ]}
      />,
    );

    const child = screen.getByRole("article", { name: "Example Child fees" });
    const balance = within(child).getByRole("region", { name: "Example Child fee balance" });
    expect(within(balance).getByText("1200.00 KES")).toBeTruthy();
    expect(
      within(child)
        .getByRole("region", { name: "Example Child fee statement" })
        .textContent?.includes("1200.00 KES"),
    ).toBe(true);
    expect(within(child).getByText("Example tuition charge")).toBeTruthy();
    expect(within(child).getByText("2026-10-15")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("distinguishes no linked children from authorized empty statement and payment history", () => {
    const { rerender } = render(<ParentChildFeesSection linkedChildren={[]} />);

    expect(screen.getByText(/authorized guardian-linked query returned no children/i)).toBeTruthy();

    rerender(
      <ParentChildFeesSection
        linkedChildren={[
          {
            childKey: "child-empty-account",
            childName: "Example Child",
            fees: {
              state: "available",
              balanceDue: "0.00",
              currency: "KES",
              charges: [],
              payments: [],
            },
          },
        ]}
      />,
    );

    const child = screen.getByRole("article", { name: "Example Child fees" });
    expect(within(child).getByText(/no statement entries/i)).toBeTruthy();
    expect(within(child).getByText(/no payment history entries/i)).toBeTruthy();
  });
});
