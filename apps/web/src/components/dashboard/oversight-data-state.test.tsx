import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  OversightStateNotice,
  oversightStateLabels,
  returnedAmount,
  returnedCount,
} from "./oversight-data-state";

afterEach(cleanup);

describe("returned values", () => {
  it("keeps a returned zero and rejects missing or malformed values", () => {
    expect(returnedAmount("0.00")).toBe("0.00");
    expect(returnedAmount("1250.5")).toBe("1250.5");
    for (const value of [undefined, null, "", "abc", "1.234", 12]) {
      expect(returnedAmount(value)).toBeNull();
    }
    expect(returnedCount(0)).toBe(0);
    for (const value of [undefined, null, -1, 1.5, "3", Number.NaN]) {
      expect(returnedCount(value)).toBeNull();
    }
  });
});

describe("OversightStateNotice", () => {
  it("defines exactly the six decision-record states", () => {
    expect(Object.keys(oversightStateLabels).sort()).toEqual(
      ["incomplete", "no-records", "stale", "unauthorized", "unavailable", "zero"].sort(),
    );
  });

  it("labels the state and keeps the message as its own text", () => {
    render(<OversightStateNotice state="no-records">Nothing recorded.</OversightStateNotice>);

    const message = screen.getByText("Nothing recorded.");
    expect(message.closest("[data-oversight-state]")?.getAttribute("data-oversight-state")).toBe(
      "no-records",
    );
    expect(screen.getByText("No records entered")).toBeTruthy();
  });
});
