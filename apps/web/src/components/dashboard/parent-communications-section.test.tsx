import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ParentCommunicationsSection } from "./parent-communications-section";

afterEach(cleanup);

describe("ParentCommunicationsSection", () => {
  it("explains unavailable guardian communications without inventing inbox behavior", () => {
    render(<ParentCommunicationsSection />);

    expect(screen.getByRole("heading", { name: "School communications", level: 2 })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "School communications unavailable" })).toBeTruthy();
    expect(
      screen.getByText(/guardian identity, child targeting, and access are unresolved/i),
    ).toBeTruthy();
    expect(
      screen.getByText(
        /No inbox, unread count, message, announcement, or delivery status is shown/i,
      ),
    ).toBeTruthy();
    expect(screen.queryByText(/\b\d+\s+unread\b/i)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link")).toBeNull();
  });
});
