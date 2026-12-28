import { describe, expect, it } from "vitest";
import { digestItemsForUser, tenderDates } from "./digest";

describe("digestItemsForUser", () => {
  const items = [
    { key: "mine", projectId: "p1", projectManagerId: "u1" },
    { key: "theirs", projectId: "p2", projectManagerId: "u2" },
    { key: "unlinked", projectId: "p3", projectManagerId: null },
    { key: "portfolio", projectId: null, projectManagerId: null },
  ];

  it("keeps only the user's own projects plus portfolio-wide tasks", () => {
    expect(digestItemsForUser(items, "u1").map((i) => i.key)).toEqual(["mine", "portfolio"]);
  });

  it("gives a user who manages nothing only portfolio-wide tasks", () => {
    expect(digestItemsForUser(items, "u9").map((i) => i.key)).toEqual(["portfolio"]);
  });
});

describe("tenderDates", () => {
  const now = new Date("2026-12-29T01:00:00Z");
  const t = (o = {}) => ({ packageNumber: "T1", title: "Pumps", status: "ISSUED", closingDate: new Date("2027-01-04"), validityDays: null as number | null, ...o });
  const titles = (o = {}) => tenderDates(t(o), now).map((d) => d.title);
  it("warns a week before a tender closes", () => {
    expect(titles()).toEqual(["Closing: T1 Pumps"]);
    expect(titles({ closingDate: new Date("2027-01-20") })).toEqual([]);
    expect(titles({ closingDate: new Date("2026-12-20") })).toEqual([]);
  });
  it("warns three weeks before prices expire, and after", () => {
    const evaluating = { status: "EVALUATION", closingDate: new Date("2026-12-01") };
    expect(titles({ ...evaluating, validityDays: 90 })).toEqual([]);
    expect(titles({ ...evaluating, validityDays: 40 })).toEqual(["Prices expiring: T1 Pumps"]);
    expect(tenderDates(t({ ...evaluating, validityDays: 10 }), now)[0].overdue).toBe(true);
  });
});
