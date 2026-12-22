// Reads a construction programme saved from Microsoft Project as XML (which
// Primavera P6 and others can save too), and compares it with a project's
// milestones. Nothing here changes anything: ProgrammeImportModal shows the
// result to be checked first.

import type { Milestone, MilestoneImportRow } from "./types";

export interface ProgrammeTask {
  key: string; // finds the same task in a later copy of the programme
  name: string;
  wbs: string;
  level: number;
  milestone: boolean;
  summary: boolean;
  percent: number;
  start: string | null; // yyyy-mm-dd
  finish: string | null;
  baselineFinish: string | null;
  actualFinish: string | null;
}

export type ProgrammeScope = "milestones" | "phases" | "all";

export interface ProgrammeRow {
  task: ProgrammeTask;
  existing: Milestone | null;
  state: "new" | "update" | "same";
  changes: Change[];
  send: MilestoneImportRow;
}

export interface Change {
  label: string;
  from: string | null;
  to: string;
  date: boolean;
}

export const SAVE_AS_XML =
  "Open the programme in Microsoft Project, choose File, Save As, and pick “XML Format (*.xml)” as the type. Then choose that file here.";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, dec, hex, name) =>
    dec ? String.fromCodePoint(Number(dec)) : hex ? String.fromCodePoint(parseInt(hex, 16)) : ENTITIES[name] ?? all
  );

const field = (xml: string, name: string) => {
  const m = new RegExp(`<${name}>([^<]*)</${name}>`).exec(xml);
  return m ? decode(m[1]).trim() : "";
};
const day = (value: string) => {
  const m = /^(\d{4})-\d{2}-\d{2}/.exec(value);
  // "No date" is written as 1984 by some versions.
  return m && Number(m[1]) > 1984 ? m[0] : null;
};

export async function readProgrammeFile(file: File): Promise<ProgrammeTask[]> {
  const head = new Uint8Array(await file.slice(0, 4).arrayBuffer());
  if (/\.mp[pt]$/i.test(file.name) || (head[0] === 0xd0 && head[1] === 0xcf)) {
    throw new Error(`This is Microsoft Project's own file type, which only Project can open. ${SAVE_AS_XML}`);
  }
  return parseProgramme(await file.text());
}

export function parseProgramme(xml: string): ProgrammeTask[] {
  if (!/<Project[\s>]/.test(xml) || !/<Task>/.test(xml)) {
    throw new Error(`This doesn't look like a programme saved from Microsoft Project. ${SAVE_AS_XML}`);
  }
  const tasks: ProgrammeTask[] = [];
  for (const [, body] of xml.matchAll(/<Task>([\s\S]*?)<\/Task>/g)) {
    // The baseline has dates of its own, under the same names.
    const baselines = [...body.matchAll(/<Baseline>([\s\S]*?)<\/Baseline>/g)].map((m) => m[1]);
    const own = body.replace(/<(Baseline|ExtendedAttribute|PredecessorLink|OutlineCode|TimephasedData)>[\s\S]*?<\/\1>/g, "");
    const uid = field(own, "UID");
    const name = field(own, "Name").replace(/\s+/g, " ");
    // The file's own title line, blank lines, and tasks that were switched off.
    if (uid === "0" || field(own, "OutlineLevel") === "0" || !name || field(own, "IsNull") === "1" || field(own, "Active") === "0") continue;
    const percent = Number(field(own, "PercentComplete")) || 0;
    const baseline = baselines.find((b) => (field(b, "Number") || "0") === "0") ?? "";
    tasks.push({
      key: field(own, "GUID") || `uid:${uid}`,
      name,
      wbs: field(own, "WBS") || field(own, "OutlineNumber"),
      level: Number(field(own, "OutlineLevel")) || 1,
      milestone: field(own, "Milestone") === "1",
      summary: field(own, "Summary") === "1",
      percent: Math.min(100, Math.max(0, Math.round(percent))),
      start: day(field(own, "Start")),
      finish: day(field(own, "Finish")),
      baselineFinish: day(field(baseline, "Finish")),
      actualFinish: day(field(own, "ActualFinish")),
    });
  }
  if (!tasks.length) throw new Error("There are no tasks in this programme.");
  return tasks;
}

// Milestones, then the main phases (the two outermost levels of grouping).
export function inScope(task: ProgrammeTask, scope: ProgrammeScope): boolean {
  return scope === "all" || task.milestone || (scope === "phases" && task.summary && task.level <= 2);
}

const plain = (s: string | null) => (s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const words = (s: string) => new Set(plain(s).split(" ").filter((w) => w.length > 2));
const toIso = (d: string) => `${d}T00:00:00.000Z`;

export function compareProgramme(tasks: ProgrammeTask[], milestones: Milestone[]): ProgrammeRow[] {
  const left = new Set(milestones);
  const found = new Map<ProgrammeTask, Milestone>();
  const match = (same: (t: ProgrammeTask, m: Milestone) => boolean) => {
    for (const t of tasks) {
      if (found.has(t)) continue;
      const matches = [...left].filter((m) => same(t, m));
      if (matches.length !== 1) continue;
      found.set(t, matches[0]);
      left.delete(matches[0]);
    }
  };
  // A bare number could belong to another programme's task: the names must
  // have something in common too.
  match((t, m) => m.programmeUid === t.key && (!t.key.startsWith("uid:") || [...words(t.name)].some((w) => words(m.taskActivity).has(w))));
  match((t, m) => plain(t.name) === plain(m.taskActivity) && !!t.wbs && t.wbs === m.wbsItem);
  const names = new Map<string, number>();
  for (const t of tasks) names.set(plain(t.name), (names.get(plain(t.name)) ?? 0) + 1);
  match((t, m) => plain(t.name) === plain(m.taskActivity) && names.get(plain(t.name)) === 1);

  return tasks.map((task) => {
    const m = found.get(task) ?? null;
    if (!m) {
      const original = task.baselineFinish ?? task.finish;
      return {
        task,
        existing: null,
        state: "new",
        changes: [],
        send: {
          taskActivity: task.name,
          programmeUid: task.key,
          percentComplete: task.percent,
          ...(task.wbs && { wbsItem: task.wbs }),
          ...(task.start && { startDate: toIso(task.start) }),
          ...(original && { originalCompletion: toIso(original) }),
          ...(task.finish && { forecastedCompletion: toIso(task.finish) }),
          ...(task.actualFinish && { actualCompletion: toIso(task.actualFinish) }),
        },
      };
    }
    const changes: Change[] = [];
    const send: MilestoneImportRow = { id: m.id, programmeUid: task.key };
    if (plain(task.name) !== plain(m.taskActivity)) {
      changes.push({ label: "Name", from: m.taskActivity, to: task.name, date: false });
      send.taskActivity = task.name;
    }
    const date = (label: string, key: "startDate" | "originalCompletion" | "forecastedCompletion" | "actualCompletion", to: string | null) => {
      const from = m[key]?.slice(0, 10) ?? null;
      if (!to || to === from) return;
      changes.push({ label, from, to, date: true });
      send[key] = toIso(to);
    };
    date("Start", "startDate", task.start);
    // The original date is what was first agreed: only ever filled in.
    if (!m.originalCompletion) date("Original", "originalCompletion", task.baselineFinish ?? task.finish);
    date("Forecast", "forecastedCompletion", task.finish);
    date("Actual", "actualCompletion", task.actualFinish);
    // Marked finished here, and the programme hasn't caught up.
    const behind = !!m.actualCompletion && !task.actualFinish;
    if (task.percent !== m.percentComplete && !behind) {
      changes.push({ label: "Complete", from: `${m.percentComplete}%`, to: `${task.percent}%`, date: false });
      send.percentComplete = task.percent;
    }
    return { task, existing: m, state: changes.length ? "update" : "same", changes, send };
  });
}
