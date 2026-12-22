import { describe, expect, it } from "vitest";
import { merge, same } from "./editMerge";

const kinds = { title: "other", dueDate: "date", cost: "number" } as const;
const was = { title: "Pump", dueDate: "2026-03-01T00:00:00.000Z", cost: "100.00" };

describe("same", () => {
  it("treats the form's and the database's versions of a value as equal", () => {
    expect(same("2026-03-01", "2026-03-01T00:00:00.000Z", "date")).toBe(true);
    expect(same("100", "100.00", "number")).toBe(true);
    expect(same("", null)).toBe(true);
    expect(same("0", null, "number")).toBe(false);
    expect(same(["a"], ["a"])).toBe(true);
  });
});

describe("merge", () => {
  it("saves as it is when nobody else changed anything", () => {
    const body = { title: "Pump 2", dueDate: "2026-03-01", cost: "100" };
    expect(merge(body, was, was, kinds)).toEqual({ save: body, clashes: [] });
  });
  it("leaves alone a field only the other person changed", () => {
    const r = merge({ title: "Pump 2", dueDate: "2026-03-01", cost: "100" }, was, { ...was, cost: "250.00" }, kinds);
    expect(r).toEqual({ save: { title: "Pump 2", dueDate: "2026-03-01" }, clashes: [] });
  });
  it("reports a field both changed", () => {
    const r = merge({ title: "Pump A", cost: "100" }, was, { ...was, title: "Pump B" }, kinds);
    expect(r.clashes).toEqual([{ field: "title", label: "Title", theirs: "Pump B", mine: "Pump A" }]);
  });
  it("isn't a clash when both made the same change", () => {
    expect(merge({ cost: 120 }, was, { ...was, cost: "120.00" }, kinds).clashes).toEqual([]);
  });
});
