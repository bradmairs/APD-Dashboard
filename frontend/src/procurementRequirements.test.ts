import { describe, expect, it } from "vitest";
import { bandFor, requirementsFor } from "./components/ProcurementRequirements";

describe("procurement requirements chart", () => {
  it("puts values in the right band", () => {
    expect(bandFor(50_000)).toBeNull();
    expect(bandFor(75_000)?.label).toBe("$75k–$1M");
    expect(bandFor(1_000_000)?.label).toBe("$75k–$1M");
    expect(bandFor(1_000_001)?.label).toBe(">$1M");
    expect(bandFor(5_000_000)?.label).toBe(">$1M");
    expect(bandFor(12_000_000)?.label).toBe(">$10M");
    expect(bandFor(40_000_001)?.label).toBe(">$40M");
  });

  it("lists the chart's requirements for a band", () => {
    expect(requirementsFor(500_000)).toEqual(["Procurement Plan", "Min 3 Responses"]);
    expect(requirementsFor(2_000_000)).toEqual([
      "Procurement Plan",
      "Select or Open Tender",
      "Local Jobs First",
      "ICN Registration",
      "Local Industry Development Plan",
    ]);
    expect(requirementsFor(25_000_000)).toHaveLength(11);
    expect(requirementsFor(50_000_000)).toHaveLength(13);
  });
});
