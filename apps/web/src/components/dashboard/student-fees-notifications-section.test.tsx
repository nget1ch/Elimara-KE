import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { StudentFeesSection } from "./student-fees-section";
import { StudentNotificationsSection } from "./student-notifications-section";

afterEach(cleanup);

describe("Student fees and notifications sections", () => {
  it("keeps personal financial information unavailable and shows no administrative actions", () => {
    render(<StudentFeesSection fees={{ state: "unavailable" }} />);

    expect(screen.getByRole("heading", { name: "Fees and payments", level: 2 })).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Personal fee information unavailable" }),
    ).toBeTruthy();
    expect(
      screen.getByText(/authorization for a personal balance, statement, and payment history/i),
    ).toBeTruthy();
    expect(screen.getByText(/school finance records are not shown/i)).toBeTruthy();
    expect(screen.getByText(/not an empty account/i)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("presents only explicitly supplied balance, statement, and payment values", () => {
    render(
      <StudentFeesSection
        fees={{
          state: "available",
          balanceDue: "1200.00",
          currency: "KES",
          charges: [
            {
              id: "charge-example-1",
              description: "Example charge",
              postedAt: "2026-10-01",
              amount: "1500.00",
              outstandingAmount: "1200.00",
              currency: "KES",
            },
          ],
          payments: [
            {
              id: "payment-example-1",
              receivedAt: "2026-10-15T10:00:00.000Z",
              amount: "300.00",
              method: "CASH",
              currency: "KES",
            },
          ],
        }}
      />,
    );

    expect(screen.getAllByText("1200.00 KES")).toHaveLength(2);
    const statement = screen.getByRole("region", { name: "Fee statement" });
    expect(within(statement).getByText("Example charge")).toBeTruthy();
    expect(within(statement).getByText("1200.00 KES")).toBeTruthy();
    const payments = screen.getByRole("region", { name: "Payment history" });
    expect(within(payments).getByText("2026-10-15T10:00:00.000Z")).toBeTruthy();
    expect(within(payments).getByText("300.00 KES")).toBeTruthy();
    expect(within(payments).getByText("CASH")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("keeps notification inbox, unread counts, and delivery statuses unavailable", () => {
    render(<StudentNotificationsSection />);

    expect(
      screen.getByRole("heading", { name: "Notifications and announcements", level: 2 }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Student notifications unavailable" })).toBeTruthy();
    expect(screen.getByText(/notifications API remains a proposal/i)).toBeTruthy();
    expect(
      screen.getByText(/No inbox, unread count, announcement, or delivery status is shown/i),
    ).toBeTruthy();
    expect(screen.queryByText(/\b\d+\s+unread\b/i)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
