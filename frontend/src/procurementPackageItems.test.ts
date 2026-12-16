import { describe, expect, it } from "vitest";
import {
  missingRequirementItems,
  packageRequirementStatus,
  packageValue,
  requirementItemTitle,
} from "./procurementPackageItems";

const pkg = (estimatedValue: number | null, awardedValue: number | null = null) => ({
  packageNumber: "TP-01",
  title: "Main works",
  estimatedValue,
  awardedValue,
});
const item = (title: string, phase: "PROCUREMENT" | "HANDOVER" = "PROCUREMENT") => ({ title, phase });

describe("tender package procurement requirements", () => {
  it("uses the awarded value, else the estimate", () => {
    expect(packageValue(pkg(2_000_000))).toBe(2_000_000);
    expect(packageValue(pkg(2_000_000, 6_000_000))).toBe(6_000_000);
    expect(packageValue(pkg(null))).toBeNull();
  });

  it("prefixes items with the package number, or the title without one", () => {
    expect(requirementItemTitle(pkg(1), "Probity Plan")).toBe("TP-01 – Probity Plan");
    expect(requirementItemTitle({ ...pkg(1), packageNumber: null }, "Probity Plan")).toBe("Main works – Probity Plan");
  });

  it("lists the band's items and skips ones already there", () => {
    const status = packageRequirementStatus(pkg(2_000_000), []);
    expect(status.band?.label).toBe(">$1M");
    expect(status.required).toHaveLength(5);
    expect(missingRequirementItems(pkg(2_000_000), [])).toHaveLength(5);

    const existing = [item("tp-01 - procurement plan"), item("TP-01 – ICN Registration"), item("TP-01 – Local Jobs First", "HANDOVER")];
    const items = missingRequirementItems(pkg(2_000_000), existing);
    expect(items.map((i) => i.title)).toEqual([
      "TP-01 – Select or Open Tender",
      "TP-01 – Local Jobs First",
      "TP-01 – Local Industry Development Plan",
    ]);
    expect(items.every((i) => i.phase === "PROCUREMENT")).toBe(true);
    // Partly added in the same band is not a band change.
    expect(packageRequirementStatus(pkg(2_000_000), existing).bandChanged).toBe(false);
  });

  it("flags requirements missing after the value moves band", () => {
    const added = missingRequirementItems(pkg(500_000), []).map((i) => item(i.title!));
    expect(added.map((i) => i.title)).toEqual(["TP-01 – Procurement Plan", "TP-01 – Min 3 Responses"]);
    expect(packageRequirementStatus(pkg(500_000), added).missing).toEqual([]);

    const moved = packageRequirementStatus(pkg(500_000, 3_000_000), added);
    expect(moved.bandChanged).toBe(true);
    expect(moved.previousBand?.label).toBe("$75k–$1M");
    expect(moved.missing).toEqual([
      "Select or Open Tender",
      "Local Jobs First",
      "ICN Registration",
      "Local Industry Development Plan",
    ]);
    expect(moved.noLongerRequired).toEqual(["Min 3 Responses"]);
  });

  it("flags a move up into a band that only adds requirements", () => {
    const added = missingRequirementItems(pkg(25_000_000), []).map((i) => item(i.title!));
    const moved = packageRequirementStatus(pkg(45_000_000), added);
    expect(moved.bandChanged).toBe(true);
    expect(moved.previousBand?.label).toBe(">$20M");
    expect(moved.missing).toEqual(["Social Procurement Binding Targets", "Mandatory Reporting"]);
  });

  it("has nothing to add below $75k or without a value", () => {
    expect(missingRequirementItems(pkg(50_000), [])).toEqual([]);
    expect(missingRequirementItems(pkg(null), [])).toEqual([]);
  });
});
