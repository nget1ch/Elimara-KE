import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlatformSchool } from "@/lib/api/platform-types";
import { PlatformSchoolDetailsSheet } from "./platform-school-details-sheet";

const activeSchool: PlatformSchool = {
  id: "school-1",
  name: "North School",
  contactEmail: "office@example.test",
  contactPhone: null,
  status: "ACTIVE",
  createdAt: "2026-10-20T00:00:00.000Z",
  updatedAt: "2026-10-20T00:00:00.000Z",
};

function renderSheet(
  school: PlatformSchool,
  onChangeStatus: (input: {
    status: Exclude<PlatformSchool["status"], "CLOSED">;
    reason: string;
  }) => Promise<void>,
  canManage = true,
) {
  return render(
    <PlatformSchoolDetailsSheet
      open
      school={school}
      canManage={canManage}
      isLoading={false}
      detailsError={null}
      onRetryDetails={vi.fn()}
      isUpdating={false}
      isChangingStatus={false}
      updateError={null}
      statusError={null}
      onOpenChange={vi.fn()}
      onUpdate={vi.fn(async () => {})}
      onChangeStatus={onChangeStatus}
    />,
  );
}

afterEach(cleanup);

describe("PlatformSchoolDetailsSheet lifecycle controls", () => {
  it("offers only the permitted ACTIVE and SUSPENDED transitions", async () => {
    const onChangeStatus = vi.fn(async () => {});
    renderSheet(activeSchool, onChangeStatus);

    expect(screen.getByRole("option", { name: "SUSPENDED" })).toBeTruthy();
    expect(screen.queryByRole("option", { name: "CLOSED" })).toBeNull();
    fireEvent.change(screen.getByLabelText("New status"), { target: { value: "SUSPENDED" } });
    fireEvent.change(screen.getByLabelText("Reason for status change"), {
      target: { value: "Temporary review" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Review status change" }));

    const confirmButton = screen.getByRole("button", { name: "Confirm SUSPENDED" });
    expect(confirmButton).toHaveProperty("disabled", false);
    fireEvent.click(confirmButton);

    await waitFor(() =>
      expect(onChangeStatus).toHaveBeenCalledWith({
        status: "SUSPENDED",
        reason: "Temporary review",
      }),
    );
  });

  it("shows historical CLOSED status without lifecycle actions", () => {
    renderSheet(
      { ...activeSchool, status: "CLOSED" },
      vi.fn(async () => {}),
    );

    expect(screen.getByText("CLOSED")).toBeTruthy();
    expect(screen.getByText(/transitions to or from CLOSED are unavailable/)).toBeTruthy();
    expect(screen.queryByLabelText("New status")).toBeNull();
    expect(screen.queryByRole("button", { name: "Review status change" })).toBeNull();
    expect(screen.queryByRole("button", { name: /reopen/i })).toBeNull();
  });

  it("keeps historical status visible and school details read-only for a non-manager", () => {
    renderSheet(
      { ...activeSchool, status: "CLOSED" },
      vi.fn(async () => {}),
      false,
    );
    expect(screen.queryByRole("option", { name: "ACTIVE" })).toBeNull();
    expect(screen.getByText("office@example.test")).toBeTruthy();
    expect(screen.getByText("CLOSED")).toBeTruthy();
    expect(screen.queryByLabelText("School name")).toBeNull();
    expect(screen.queryByLabelText("New status")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save school details" })).toBeNull();
  });
});
