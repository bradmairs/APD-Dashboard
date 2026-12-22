import { describe, expect, it } from "vitest";
import { entriesNearestNow, financialYearMonths, financialYearOf, yearOutlook } from "./cashflow";
import { CashFlowEntry } from "./types";

function entry(month: string, type: "ACTUAL" | "FORECAST"): CashFlowEntry {
  return { id: `${month}-${type}`, month: `${month}-01T00:00:00.000Z`, type, amount: "1" } as CashFlowEntry;
}

describe("entriesNearestNow", () => {
  const entries = [
    entry("2026-01", "ACTUAL"),
    entry("2026-04", "ACTUAL"),
    entry("2026-07", "ACTUAL"),
    entry("2026-08", "ACTUAL"),
    entry("2026-09", "ACTUAL"),
    entry("2026-10", "FORECAST"),
    entry("2026-10", "ACTUAL"),
    entry("2026-11", "FORECAST"),
    entry("2026-12", "FORECAST"),
    entry("2027-06", "FORECAST"),
  ];
  const now = new Date(2026, 9, 30); // 30 Oct 2026

  it("keeps the five months around the current month, both entries of a month, in order", () => {
    expect(entriesNearestNow(entries, 5, now).map((e) => e.id)).toEqual([
      "2026-08-ACTUAL",
      "2026-09-ACTUAL",
      "2026-10-FORECAST",
      "2026-10-ACTUAL",
      "2026-11-FORECAST",
      "2026-12-FORECAST",
    ]);
  });

  it("falls back to the most recent months for a finished project", () => {
    const old = entries.slice(0, 5);
    expect(entriesNearestNow(old, 3, now).map((e) => e.id)).toEqual([
      "2026-07-ACTUAL",
      "2026-08-ACTUAL",
      "2026-09-ACTUAL",
    ]);
  });
});

describe("financial years", () => {
  it("run from July to June", () => {
    expect(["2026-06-01T00:00:00.000Z", "2026-07-01T00:00:00.000Z", "2099-12"].map(financialYearOf)).toEqual(["2025-26", "2026-27", "2099-00"]);
    const months = financialYearMonths("2026-27");
    expect([months.length, months[0], months[5], months[6], months[11]]).toEqual([12, "2026-07", "2026-12", "2027-01", "2027-06"]);
  });

  it("expect the actual where there is one, and the forecast where there isn't", () => {
    const e = (projectId: string, month: string, type: "ACTUAL" | "FORECAST", amount: number) =>
      ({ id: `${projectId}${month}${type}`, projectId, month: `${month}-01T00:00:00.000Z`, type, amount: String(amount) }) as unknown as CashFlowEntry;
    const entries = [
      e("a", "2026-06", "ACTUAL", 999), // last year
      e("a", "2026-08", "FORECAST", 100),
      e("a", "2026-08", "ACTUAL", 150),
      e("b", "2026-08", "FORECAST", 40), // finished, no actual yet
      e("a", "2027-02", "FORECAST", 200),
      e("c", "2026-09", "ACTUAL", 5), // never forecast
    ];
    expect(yearOutlook(entries, "2026-27", "2026-12")).toEqual({
      planned: 340,
      actual: 155,
      expected: 395,
      missing: [{ projectId: "b", month: "2026-08" }],
    });
  });
});
