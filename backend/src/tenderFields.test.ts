import { describe, expect, it } from "vitest";
import { membersToScore, mergeScores, readCriteria, readPanel } from "./tenderFields";

describe("tender criteria", () => {
  it("cleans a good list", () => {
    expect(readCriteria([{ id: "a", name: " Price ", weight: "40", fromPrice: true, extra: 1 }])).toEqual([{ id: "a", name: "Price", weight: 40, fromPrice: true }]);
    expect(readCriteria([])).toEqual([]);
  });
  it("says what's wrong", () => {
    const c = (o = {}) => ({ id: "a", name: "Price", weight: 40, ...o });
    expect(readCriteria("x")).toMatch(/list/);
    expect(readCriteria([null])).toMatch(/list/);
    expect(readCriteria([c({ name: " " })])).toMatch(/name/);
    expect(readCriteria([c(), c()])).toMatch(/own id/);
    expect(readCriteria([c({ weight: 0 })])).toMatch(/weighting/);
    expect(readCriteria([c({ weight: "x" })])).toMatch(/weighting/);
    expect(readCriteria([c({ fromPrice: true }), c({ id: "b", fromPrice: true })])).toMatch(/Only one/);
  });
});

describe("tender panel", () => {
  it("needs a name and a conflict answer", () => {
    expect(readPanel([{ name: "A. Example", role: "Chair", conflict: "NONE" }])).toEqual([
      { id: "A. Example", name: "A. Example", userId: null, scoring: true, role: "Chair", conflict: "NONE", note: "" },
    ]);
    expect(readPanel([{ name: "", conflict: "NONE" }])).toMatch(/name/);
    expect(readPanel([{ name: "A", conflict: "MAYBE" }])).toMatch(/conflict/);
    expect(readPanel([{ name: "A", conflict: "NONE" }, { name: "A", conflict: "NONE" }])).toMatch(/twice/);
  });
  it("knows who still has scoring to do", () => {
    const pkg = {
      criteria: [{ id: "p", fromPrice: true }, { id: "m", fromPrice: false }],
      panel: [{ name: "Old style" }, { id: "b", name: "B" }, { id: "c", name: "Probity", scoring: false }],
    };
    const tenders = [{ id: "t1", stage: "SUBMITTED", conforming: true }, { id: "t2", stage: "SUBMITTED", conforming: false }, { id: "t3", stage: "INVITED", conforming: null }];
    expect(membersToScore(pkg, tenders, [])).toEqual(["Old style", "b"]);
    expect(membersToScore(pkg, tenders, [{ tenderSubmissionId: "t1", memberId: "b", scores: { m: 0 } }])).toEqual(["Old style"]);
    expect(membersToScore(pkg, [], [])).toEqual([]);
  });
});

describe("tender scores", () => {
  it("lays new scores over the old ones", () => {
    expect(mergeScores({ a: 5, b: 6 }, { b: "7.5", c: 0 })).toEqual({ a: 5, b: 7.5, c: 0 });
    expect(mergeScores({ a: 5, b: 6 }, { a: null })).toEqual({ b: 6 });
  });
  it("refuses scores outside 0 to 10", () => {
    expect(mergeScores({}, { a: 11 })).toMatch(/between 0 and 10/);
    expect(mergeScores({}, { a: "x" })).toMatch(/between 0 and 10/);
    expect(mergeScores({}, [])).toMatch(/by criterion/);
  });
});
