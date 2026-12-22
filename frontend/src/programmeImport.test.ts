import { describe, expect, it } from "vitest";
import { compareProgramme, inScope, parseProgramme, readProgrammeFile } from "./programmeImport";
import type { Milestone } from "./types";

const task = (uid: number, name: string, extra = "", { level = 2, wbs = `1.${uid}`, finish = "2027-03-05", guid = "" } = {}) => `
  <Task><UID>${uid}</UID>${guid && `<GUID>${guid}</GUID>`}<ID>${uid}</ID><Name>${name}</Name><Active>1</Active><IsNull>0</IsNull><WBS>${wbs}</WBS>
  <OutlineLevel>${level}</OutlineLevel><Start>2027-03-01T08:00:00</Start><Finish>${finish}T17:00:00</Finish>${extra}</Task>`;
const file = (...tasks: string[]) => `<?xml version="1.0" encoding="UTF-8"?><Project xmlns="http://schemas.microsoft.com/project"><Name>P</Name><Tasks>
  <Task><UID>0</UID><Name>Pump station</Name><OutlineLevel>0</OutlineLevel></Task>${tasks.join("")}</Tasks></Project>`;
const milestone = (id: string, taskActivity: string, more: Partial<Milestone> = {}): Milestone => ({
  id, projectId: "p", taskActivity, wbsItem: null, percentComplete: 0, startDate: null, originalCompletion: null, forecastedCompletion: null,
  actualCompletion: null, notes: null, programmeUid: null, sortOrder: 0, createdAt: "", updatedAt: "", ...more,
});

describe("Reading a programme", () => {
  it("reads each task, with its baseline kept apart from its own dates", () => {
    const tasks = parseProgramme(
      file(
        task(1, "Civil works", "<Summary>1</Summary>", { level: 1 }),
        task(2, "Practical completion &amp; handover", `<Milestone>1</Milestone><PercentComplete>40</PercentComplete>
          <Baseline><Number>0</Number><Start>2027-02-01T08:00:00</Start><Finish>2027-02-12T17:00:00</Finish></Baseline>`),
        task(3, "Switched off").replace("<Active>1", "<Active>0"),
        "<Task><UID>4</UID><IsNull>1</IsNull></Task>"
      )
    );
    expect(tasks.map((t) => t.name)).toEqual(["Civil works", "Practical completion & handover"]);
    expect(tasks[1]).toMatchObject({ milestone: true, percent: 40, start: "2027-03-01", finish: "2027-03-05", baselineFinish: "2027-02-12", actualFinish: null, wbs: "1.2" });
    expect(tasks.map((t) => inScope(t, "milestones"))).toEqual([false, true]);
    expect(tasks.map((t) => inScope(t, "phases"))).toEqual([true, true]);
  });

  it("explains what to do with other files", async () => {
    expect(() => parseProgramme("<html></html>")).toThrow(/XML Format/);
    await expect(readProgrammeFile(new File([new Uint8Array([0xd0, 0xcf, 0x11, 0xe0])], "programme.mpp"))).rejects.toThrow(/own file type.*XML Format/);
  });
});

describe("Comparing with the milestones", () => {
  it("adds what's new, and updates what's there without touching the original date", () => {
    const tasks = parseProgramme(file(task(1, "Tender awarded", "<PercentComplete>100</PercentComplete><ActualFinish>2027-03-04T17:00:00</ActualFinish>"), task(2, "Concrete pour")));
    const [award, pour] = compareProgramme(tasks, [milestone("a", "Tender Awarded.", { originalCompletion: "2027-01-10T00:00:00.000Z", forecastedCompletion: "2027-02-10T00:00:00.000Z" })]);
    expect(award.state).toBe("update");
    expect(award.send).toEqual({
      id: "a", programmeUid: "uid:1", startDate: "2027-03-01T00:00:00.000Z", forecastedCompletion: "2027-03-05T00:00:00.000Z",
      actualCompletion: "2027-03-04T00:00:00.000Z", percentComplete: 100,
    });
    expect(award.changes.map((c) => c.label)).toEqual(["Start", "Forecast", "Actual", "Complete"]);
    expect(pour).toMatchObject({ state: "new", send: { taskActivity: "Concrete pour", originalCompletion: "2027-03-05T00:00:00.000Z" } });
  });

  it("finds a renamed task by its number, but not another programme's", () => {
    const tasks = parseProgramme(file(task(7, "Pump installation (revised)"), task(8, "Landscaping", "", { guid: "G-8" })));
    const mine = [milestone("a", "Pump installation", { programmeUid: "uid:7" }), milestone("b", "Site clean up", { programmeUid: "G-8" })];
    expect(compareProgramme(tasks, mine).map((r) => r.existing?.id)).toEqual(["a", "b"]);
    expect(compareProgramme(tasks, [milestone("a", "Design report", { programmeUid: "uid:7" })])[0].state).toBe("new");
  });

  it("doesn't guess between two with the same name, or undo what's finished", () => {
    const twice = parseProgramme(file(task(1, "Inspection"), task(2, "Inspection")));
    expect(compareProgramme(twice, [milestone("a", "Inspection")]).every((r) => !r.existing)).toBe(true);
    const [row] = compareProgramme(parseProgramme(file(task(1, "Handover"))), [
      milestone("a", "Handover", { percentComplete: 100, actualCompletion: "2027-03-03T00:00:00.000Z", startDate: "2027-03-01T00:00:00.000Z", originalCompletion: "2027-03-05T00:00:00.000Z", forecastedCompletion: "2027-03-05T00:00:00.000Z" }),
    ]);
    expect(row.state).toBe("same");
  });
});
