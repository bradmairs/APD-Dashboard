import { describe, expect, it } from "vitest";
import { isClosedStatus, isStartedStatus, ownerMatches, parseDueDate, sameActionScore } from "./minutesActions";

const day = (d: Date | null) => d?.toISOString().slice(0, 10) ?? null;

describe("ownerMatches", () => {
  const pm = ["Alex Turner"];
  const all = ["Alex Turner", "Sam Lee", "Alex / Sam", "AT"];
  it("matches the full name, initials, short forms and shared rows", () => {
    for (const owner of ["Alex Turner", "alex turner (CMP)", "AT", "A Turner", "A. Turner", "Alex T", "Turner", "Alex / Sam", "Sam, Alex Turner"]) {
      expect(ownerMatches(owner, pm, all), owner).toBe(true);
    }
  });
  it("does not match other people", () => {
    for (const owner of ["Sam Lee", "GVW", "", "Alexandra Smith"]) {
      expect(ownerMatches(owner, pm, all), owner).toBe(false);
    }
  });
  it("matches a manager recorded by initial against the full name", () => {
    expect(ownerMatches("Alex Nguyen", ["A. Nguyen"])).toBe(true);
    expect(ownerMatches("Alex Nguyen / Jo Wilson", ["A. Nguyen"])).toBe(true);
    expect(ownerMatches("Sam Nguyen", ["A. Nguyen"])).toBe(false);
  });
  it("won't match a bare first name shared with another owner", () => {
    expect(ownerMatches("Alex", pm, ["Alex Turner", "Alex Brown"])).toBe(false);
  });
});

describe("parseDueDate", () => {
  it("reads common formats as Australian dates", () => {
    for (const t of ["5 Nov 2026", "Friday 5th November 2026", "Thu, 5 November 2026", "05/11/2026", "5/11/26", "5.11.2026", "5-Nov-26", "2026-11-05", "November 5, 2026", "By 5 Nov 2026", "Due: 5/11/2026", "COB 5 Nov 2026", "29 Oct 2026\n5 Nov 2026"]) {
      expect(day(parseDueDate(t)), t).toBe("2026-11-05");
    }
  });
  it("counts from the meeting when the date is relative", () => {
    // A Wednesday.
    const context = { meetingDate: new Date("2026-11-04"), nextMeetingDate: new Date("2026-11-18") };
    const expected: Record<string, string> = {
      "12 Nov": "2026-11-12", "12/11": "2026-11-12", "10 January": "2027-01-10", "28 Oct": "2026-10-28",
      Friday: "2026-11-06", "by Fri": "2026-11-06", Wednesday: "2026-11-11", "end of November": "2026-11-30", "end Dec": "2026-12-31",
      EOM: "2026-11-30", "By end of the week / before works start": "2026-11-06", "end of week": "2026-11-06", "next meeting": "2026-11-18", "2 weeks": "2026-11-18", "within 3 days": "2026-11-07",
    };
    for (const [t, date] of Object.entries(expected)) expect(day(parseDueDate(t, context)), t).toBe(date);
  });
  it("treats anything else as no due date", () => {
    for (const t of ["TBC", "ASAP", "Ongoing", "", "31/02/2026", "Friday", "12 Nov", "Stage 2"]) expect(parseDueDate(t), t).toBeNull();
    for (const t of ["TBC", "ASAP", "Ongoing", "Stage 2", "monthly report"]) expect(parseDueDate(t, { meetingDate: new Date("2026-11-04") }), t).toBeNull();
  });
});

describe("statuses", () => {
  it("recognises finished and started actions", () => {
    for (const s of ["Closed", " complete ", "Closed 5/11", "Done - see RFI", "100%"]) expect(isClosedStatus(s), s).toBe(true);
    for (const s of ["Open", "Not complete", "In progress", "", "Completion due"]) expect(isClosedStatus(s), s).toBe(false);
    for (const s of ["In progress", "Ongoing", "Underway"]) expect(isStartedStatus(s), s).toBe(true);
  });
});

describe("sameActionScore", () => {
  it("recognises an action carried over in slightly different words", () => {
    expect(sameActionScore("Issue the site access permit", "Issue the site access permit.")).toBe(1);
    expect(sameActionScore("Submit revised construction programme", "Contractor to submit the revised construction programme")).toBeGreaterThan(0);
    expect(sameActionScore("Issue RFI 12 to the designer", "Send RFI 12 to designer")).toBeGreaterThan(0);
  });
  it("keeps different actions apart", () => {
    expect(sameActionScore("Issue RFI 12 to the designer", "Issue RFI 13 to the designer")).toBe(0);
    expect(sameActionScore("Submit revised construction programme", "Submit revised safety plan")).toBe(0);
    expect(sameActionScore("Submit SWMS", "Submit the SWMS for the crane lift at the new wet well")).toBe(0);
  });
});
