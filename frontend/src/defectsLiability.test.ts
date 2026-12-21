import { describe, expect, it } from "vitest";
import { addMonths, defectsLiability, dlpMonths } from "./defectsLiability";

describe("defects liability", () => {
  it("defaults to 12 months", () => {
    expect(dlpMonths({ defectsLiabilityMonths: null })).toBe(12);
    expect(dlpMonths({})).toBe(12);
    expect(dlpMonths({ defectsLiabilityMonths: 24 })).toBe(24);
  });

  it("adds calendar months, clamping to the month's last day", () => {
    expect(addMonths(new Date("2026-01-31T00:00:00Z"), 1).toISOString().slice(0, 10)).toBe("2026-02-28");
    expect(addMonths(new Date("2026-03-15T00:00:00Z"), 12).toISOString().slice(0, 10)).toBe("2027-03-15");
  });

  it("is null until there's an actual completion date", () => {
    expect(defectsLiability({ actualCompletionDate: null, defectsLiabilityMonths: null })).toBeNull();
  });

  it("measures the period from actual completion", () => {
    const now = new Date("2026-07-01T00:00:00Z").getTime();
    const dlp = defectsLiability({ actualCompletionDate: "2026-01-01T00:00:00Z", defectsLiabilityMonths: null }, now)!;
    expect(dlp.end.toISOString().slice(0, 10)).toBe("2027-01-01");
    expect(dlp.pct).toBe(50);
    expect(dlp.ended).toBe(false);
    const later = defectsLiability({ actualCompletionDate: "2026-01-01T00:00:00Z", defectsLiabilityMonths: 3 }, now)!;
    expect(later.pct).toBe(100);
    expect(later.ended).toBe(true);
  });
});
