import { describe, expect, it } from "vitest";
import type { TenderPackage, TenderSubmission } from "../types";
import { awardState, contractFor, evaluate, issueBy, notYetTold, submissionCount, tenderDateAlerts, tenderPrompts, validityExpiry } from "./evaluation";

const TODAY = "2026-12-28";
const criteria = [
  { id: "price", name: "Price", weight: 40, fromPrice: true },
  { id: "method", name: "Methodology", weight: 60, fromPrice: false },
];
const pkg = (o: Partial<TenderPackage> = {}) =>
  ({
    id: "p", packageNumber: null, title: "Main", method: "OPEN", status: "EVALUATION", closingDate: "2026-12-01T00:00:00.000Z", siteBriefingDate: null,
    targetAwardDate: null, validityDays: null, criteria: [], panel: [], submissionsReceived: null, estimatedValue: 2_000_000, awardedTo: null,
    awardedValue: null, dateAwarded: null, ...o,
  }) as unknown as TenderPackage;
const sub = (name: string, o: Partial<TenderSubmission> = {}) =>
  ({
    id: name, tendererName: name, stage: "SUBMITTED", tenderPrice: null, conforming: true, score: null, rank: null, recommended: false, scores: {},
    outcomeAdvisedDate: null, notes: null, ...o,
  }) as unknown as TenderSubmission;
const texts = (p: TenderPackage, s: TenderSubmission[] = [], log: Parameters<typeof tenderPrompts>[2] = [], contracts: Parameters<typeof tenderPrompts>[3] = []) =>
  tenderPrompts(p, s, log, contracts, TODAY).map((x) => x.text);

describe("evaluating tenders", () => {
  it("weights the scores, scores price against the lowest, and ranks", () => {
    const rows = evaluate(pkg({ criteria }), [
      sub("B", { tenderPrice: "2000000", scores: { method: 9 } }),
      sub("A", { tenderPrice: "1600000", scores: { method: 6 } }),
    ]);
    expect(rows.map((r) => [r.submission.id, r.rank, r.total])).toEqual([["B", 1, 86], ["A", 2, 76]]);
    expect(rows[0].scores.price).toBe(8);
    expect([rows[1].vsEstimate, rows[0].vsLowest]).toEqual([-20, 25]);
  });
  it("leaves out the total until everything is scored", () => {
    const [r] = evaluate(pkg({ criteria }), [sub("A", { tenderPrice: "100" })]);
    expect([r.total, r.scored, r.rank]).toEqual([null, 1, null]);
  });
  it("ignores a non-conforming tender for the lowest price and the ranking", () => {
    const rows = evaluate(pkg({ criteria }), [
      sub("Cheap", { tenderPrice: "100", conforming: false, scores: { method: 10 } }),
      sub("Good", { tenderPrice: "200", scores: { method: 5 } }),
    ]);
    expect(rows.map((r) => [r.submission.id, r.rank])).toEqual([["Good", 1], ["Cheap", null]]);
    expect(rows[0].scores.price).toBe(10);
    expect(rows[1].scores.price).toBe(10); // never over 10
  });
  it("shares a rank between equal scores", () => {
    const only = [{ id: "m", name: "M", weight: 100, fromPrice: false }];
    const rows = evaluate(pkg({ criteria: only }), [sub("A", { scores: { m: 7 } }), sub("B", { scores: { m: 7 } }), sub("C", { scores: { m: 5 } })]);
    expect(rows.map((r) => r.rank)).toEqual([1, 1, 3]);
  });
  it("keeps typed-in scores and ranks when there are no criteria", () => {
    const rows = evaluate(pkg(), [sub("B", { score: "70.5", rank: 2 }), sub("A", { score: "80", rank: 1 })]);
    expect(rows.map((r) => [r.submission.id, r.total, r.rank])).toEqual([["A", 80, 1], ["B", 70.5, 2]]);
  });
  it("counts tenders received, not those only invited", () => {
    expect(submissionCount({ submissionsReceived: null }, [sub("A"), sub("B", { stage: "INVITED" })])).toBe(1);
    expect(submissionCount({ submissionsReceived: 4 }, [sub("A")])).toBe(4);
  });
});

describe("tender dates", () => {
  it("works out validity and when to go to market", () => {
    expect(validityExpiry(pkg({ validityDays: 90 }))).toBe("2027-03-01");
    expect(validityExpiry(pkg())).toBeNull();
    expect(issueBy("2027-08-31")).toBe("2027-04-30");
    expect(issueBy("2027-08-31", 2)).toBe("2027-06-30");
    expect(issueBy("2027-02-10T00:00:00.000Z")).toBe("2026-10-10");
  });
});

describe("what a tender needs next", () => {
  it("planned", () => {
    expect(texts(pkg({ status: "PLANNED", targetAwardDate: "2027-02-10" }))[0]).toMatch(/Should have gone to market by 10 Oct/);
    expect(texts(pkg({ status: "PLANNED", criteria }))).toEqual([]);
  });
  it("issued", () => {
    expect(texts(pkg({ status: "ISSUED", closingDate: "2026-12-20" }))[0]).toMatch(/move to Evaluation/);
    expect(texts(pkg({ status: "ISSUED", closingDate: "2027-02-20" }), [], [{ kind: "QUERY", responseDate: null }, { kind: "ADDENDUM", responseDate: null }])).toEqual([
      "Answer 1 tenderer query",
      "Closes in 54 days",
    ]);
  });
  it("evaluation, step by step", () => {
    const p = pkg({ criteria, panel: [{ name: "A", role: "", conflict: "NOT_DECLARED", note: "" }] });
    expect(texts(p)).toEqual(["1 panel member still to declare conflicts of interest", "Record the tenders received"]);
    const q = pkg({ criteria });
    expect(texts(q, [sub("A", { conforming: null })])).toEqual(["Check 1 tender for conformance", "Finish scoring 1 tender"]);
    const done = { tenderPrice: "10", scores: { method: 5 } };
    expect(texts(q, [sub("A", done)])).toEqual(["Choose the recommended tenderer"]);
    expect(texts(q, [sub("A", { ...done, recommended: true })])).toEqual(["Request approval to award"]);
  });
  it("evaluation with a panel, then approval", () => {
    const p = pkg({ criteria, panel: [{ name: "A", role: "", conflict: "NONE", note: "" }] });
    const next = (s: TenderSubmission, more: Parameters<typeof tenderPrompts>[5]) => tenderPrompts(p, [s], [], [], TODAY, more).map((x) => x.text);
    expect(next(sub("A"), { panelToScore: 2 })).toEqual(["2 panel members still to score"]);
    expect(next(sub("A"), { panelToScore: 0 })).toEqual(["Agree the final scores for 1 tender"]);
    const best = sub("A", { tenderPrice: "10", scores: { method: 5 }, recommended: true });
    const by = { approverName: "R. Example", subjectId: "A", amount: "10" };
    expect(next(best, { approval: { ...by, status: "PENDING" } })[0]).toMatch(/^Waiting on R. Example/);
    expect(next(best, { approval: { ...by, status: "REJECTED" } })[0]).toMatch(/didn't approve/);
    expect(next(best, { approval: { ...by, status: "APPROVED" } })[0]).toMatch(/ready to award/);
    expect(next(best, { approval: { ...by, status: "APPROVED", subjectId: "B" } })[0]).toMatch(/has changed/);
  });
  it("an approval covers that tenderer, up to that price", () => {
    const ok = { status: "APPROVED" as const, approverName: "R", subjectId: "A", amount: "100.00" };
    expect([awardState(ok, "A", 100), awardState(ok, "A", 90), awardState(ok, "A", 101), awardState(ok, "B", 100), awardState(null, "A", 1)]).toEqual([
      "approved", "approved", "changed", "changed", "none",
    ]);
  });
  it("flags closing and expiring tenders for the bell", () => {
    const what = (o: Partial<TenderPackage>) => tenderDateAlerts(pkg(o), TODAY).map((a) => a.what);
    expect(what({ status: "ISSUED", closingDate: "2027-01-04" })).toEqual(["closes"]);
    expect(what({ status: "ISSUED", closingDate: "2027-01-05" })).toEqual([]);
    expect(what({ validityDays: 40 })).toEqual(["expires"]);
    expect(what({ validityDays: 20 })).toEqual(["expired"]);
    expect(what({ status: "AWARDED", validityDays: 20 })).toEqual([]);
  });
  it("puts late and expiring first", () => {
    expect(texts(pkg({ validityDays: 20 }))[0]).toMatch(/ran out/);
    expect(texts(pkg({ validityDays: 40 }))[0]).toMatch(/runs out 10 Jan 2027/);
  });
  it("checks the value against the requirements chart", () => {
    expect(texts(pkg({ estimatedValue: 500_000 }), [sub("A")]).join()).toMatch(/1 response: at least 3/);
    expect(texts(pkg({ method: "DIRECT_ENGAGE" })).join()).toMatch(/select or open tender/);
    expect(texts(pkg({ method: "SELECTIVE", estimatedValue: 25_000_000 })).join()).toMatch(/An open tender/);
  });
  it("awarded: tells the others and adds the contract, while it's recent", () => {
    const p = pkg({ status: "AWARDED", awardedTo: "A", dateAwarded: "2026-12-20" });
    const s = [sub("a "), sub("B"), sub("C", { stage: "DECLINED" })];
    expect(notYetTold(p, s).map((x) => x.id)).toEqual(["B"]);
    expect(texts(p, s)).toEqual(["Tell 1 unsuccessful tenderer the outcome", "No contract record yet"]);
    expect(texts(p, [], [], [{ partyName: "a", tenderPackageId: null }])).toEqual([]);
    expect(texts({ ...p, dateAwarded: "2025-12-20" }, s)).toEqual([]);
    expect(contractFor(p, [{ partyName: "A", tenderPackageId: "other" }])).toBeUndefined();
  });
});
