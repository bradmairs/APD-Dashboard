import { ActionItemStatus, TaskStatus } from "@prisma/client";
import { prisma } from "./prisma";
import { logActivity } from "./activityLog";
import { isClosedStatus, isStartedStatus, ownerMatches, parseDueDate, sameActionScore } from "./minutesActions";
import { fullOwner, readMinutes } from "./minutesReader";
import { createNextOccurrence } from "./routes/tasks";

// Importing the actions from minutes is two steps, so someone confirms
// before anything is added or changed:
//   1. preview — read the document's actions and decisions (see
//      minutesReader.ts), route each one (the project manager's own go to
//      the project's Tasks, everyone else's to Actions & Decisions), and
//      compare it with what's already open on the project;
//   2. add — what was ticked, as corrected in the review, is added, or
//      updates the task or action it repeats.

export type ActionDestination = "task" | "action" | "decision";

// The task or action already on the project that a row repeats.
interface Existing {
  kind: "task" | "action";
  id: string;
  title: string;
  status: TaskStatus | ActionItemStatus;
  dueDate: string | null;
}

interface Changes {
  status?: "IN_PROGRESS" | "DONE";
  dueDate?: string;
}

export interface ActionCandidate {
  action: string;
  // The owner as written in the minutes, e.g. "BM / Lachlan".
  ownerInMinutes: string;
  // The same people by full name, where the attendees show who they are.
  owner: string;
  dueText: string;
  dueDate: string | null;
  destination: ActionDestination;
  // "new" isn't on the project yet; "update" is, and the minutes change its
  // due date or status; "duplicate" is, with nothing to change; "closed" is
  // marked done in the minutes and isn't on the project. New ones and
  // updates start ticked.
  state: "new" | "update" | "duplicate" | "closed";
  existing?: Existing;
  changes?: Changes;
}

export interface ActionImportPreview {
  // The project manager, or null when the project has none set (then every
  // action is offered for Actions & Decisions).
  manager: string | null;
  fileName: string;
  // Actions and decisions found in the document.
  found: number;
  candidates: ActionCandidate[];
}

export interface ImportItem {
  action: string;
  owner: string;
  dueText: string;
  dueDate: string | null;
  destination: ActionDestination;
  // Marked done in the minutes: added as already closed.
  closed: boolean;
  update?: { kind: "task" | "action"; id: string } & Changes;
}

const MAX_TITLE = 200;

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();
const normTitle = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

// One item sent back from the review, or null when it isn't one.
export function parseImportItem(value: unknown): ImportItem | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const date = (v: unknown) => {
    const d = typeof v === "string" && v ? new Date(v) : null;
    return d && !Number.isNaN(d.getTime()) ? d.toISOString() : null;
  };
  if (!text(raw.action)) return null;
  if (!["task", "action", "decision"].includes(raw.destination as string)) return null;
  const update = raw.update as Record<string, unknown> | undefined;
  if (update && (!["task", "action"].includes(update.kind as string) || !text(update.id))) return null;
  return {
    action: text(raw.action).slice(0, 5000),
    owner: text(raw.owner).slice(0, 200),
    dueText: text(raw.dueText).slice(0, 200),
    dueDate: date(raw.dueDate),
    destination: raw.destination as ActionDestination,
    closed: raw.closed === true,
    ...(update
      ? {
          update: {
            kind: update.kind as "task" | "action",
            id: text(update.id),
            ...(update.status === "DONE" || update.status === "IN_PROGRESS" ? { status: update.status } : {}),
            ...(date(update.dueDate) ? { dueDate: date(update.dueDate)! } : {}),
          },
        }
      : {}),
  };
}

type Known = Existing & {
  decision: boolean;
  owner: string | null;
  // Its wording: the title, and the full text when the title was shortened.
  texts: string[];
  // When the meeting it came from was held.
  since: Date | null;
};

async function onProject(projectId: string): Promise<Known[]> {
  const [actions, tasks] = await Promise.all([
    prisma.actionItem.findMany({ where: { projectId }, orderBy: { createdAt: "asc" } }),
    prisma.task.findMany({
      where: { projectId },
      orderBy: { createdAt: "asc" },
      include: { meetingMinutes: { select: { meetingDate: true } } },
    }),
  ]);
  const texts = (title: string, description: string | null) => [
    title,
    // A task keeps the full wording as its first paragraph, then the import note.
    ...(description ? [description, description.split("\n\n")[0]] : []),
  ];
  return [
    ...actions.map((a) => ({
      kind: "action" as const, id: a.id, title: a.title, status: a.status, dueDate: a.dueDate?.toISOString() ?? null,
      decision: a.type === "DECISION", owner: a.ownerName, texts: texts(a.title, a.description), since: a.dateRaised,
    })),
    ...tasks.map((t) => ({
      kind: "task" as const, id: t.id, title: t.title, status: t.status, dueDate: t.dueDate?.toISOString() ?? null,
      decision: false, owner: null, texts: texts(t.title, t.description), since: t.meetingMinutes?.meetingDate ?? null,
    })),
  ];
}

// Which record on the project each row repeats: the same wording first,
// then the closest wording among what's still open. Each record is matched
// once.
function matchRows(rows: { text: string; decision: boolean; owner: string }[], known: Known[]): (Known | null)[] {
  const matches: (Known | null)[] = rows.map(() => null);
  const used = new Set<string>();
  const claim = (i: number, k: Known | undefined) => {
    if (!k) return;
    matches[i] = k;
    used.add(k.id);
  };
  rows.forEach((row, i) => {
    const same = known.filter(
      (k) => !used.has(k.id) && k.decision === row.decision && k.texts.some((t) => normTitle(t) === normTitle(row.text))
    );
    claim(i, same.find((k) => k.status !== "DONE") ?? same[same.length - 1]);
  });
  const pairs = rows.flatMap((row, i) =>
    matches[i]
      ? []
      : known
          .filter((k) => k.decision === row.decision && (k.status !== "DONE" || k.decision))
          // Someone else's action in similar words is another action.
          .filter((k) => !k.owner || !row.owner || ownerMatches(row.owner, [k.owner]) || ownerMatches(k.owner, [row.owner]))
          .map((k) => ({ i, k, score: Math.max(...k.texts.slice(0, 1).concat(k.texts.slice(2)).map((t) => sameActionScore(t, row.text))) }))
          .filter((p) => p.score > 0)
  );
  for (const { i, k } of pairs.sort((a, b) => b.score - a.score)) {
    if (!matches[i] && !used.has(k.id)) claim(i, k);
  }
  return matches;
}

async function managerOf(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true, projectManager: true, projectManagerUser: { select: { name: true } } },
  });
  if (!project) throw new Error("Project not found");
  const names = [project.projectManager, project.projectManagerUser?.name].filter((n): n is string => !!n);
  return { project, names, manager: names[0] ?? null };
}

// Step 1: everything in the document, routed and compared; nothing changed.
export async function previewMinutesActions(input: {
  meetingId: string;
  fileName: string;
  html: string;
}): Promise<ActionImportPreview> {
  const meeting = await prisma.meetingMinutes.findUniqueOrThrow({ where: { id: input.meetingId } });
  const pm = await managerOf(meeting.projectId);
  const context = { meetingDate: meeting.meetingDate, nextMeetingDate: meeting.nextMeetingDate };
  const doc = readMinutes(input.html, input.fileName, context);

  const allOwners = [...doc.actions.map((r) => r.owner), ...doc.people.map((p) => p.name)];
  const rows = [
    ...doc.actions.map((r) => {
      const owner = oneLine(fullOwner(r.owner, doc.people));
      return {
        text: oneLine(r.action),
        ownerInMinutes: oneLine(r.owner),
        owner,
        due: r.due,
        status: r.status,
        decision: false,
        mine: ownerMatches(r.owner, pm.names, allOwners) || ownerMatches(owner, pm.names, allOwners),
      };
    }),
    ...doc.decisions.map((text) => ({ text, ownerInMinutes: "", owner: "", due: "", status: "", decision: true, mine: false })),
  ];

  const matches = matchRows(rows, await onProject(meeting.projectId));
  const candidates = rows.map((row, i): ActionCandidate => {
    const due = parseDueDate(row.due, context)?.toISOString() ?? null;
    const base = {
      action: row.text,
      ownerInMinutes: row.ownerInMinutes,
      owner: row.owner,
      dueText: oneLine(row.due),
      dueDate: due,
      destination: (row.decision ? "decision" : row.mine ? "task" : "action") as ActionDestination,
    };
    const closed = isClosedStatus(row.status);
    const match = matches[i];
    if (!match) return { ...base, state: closed ? "closed" : "new" };

    const { kind, id, title, status, dueDate } = match;
    const changes: Changes = {};
    // Minutes from before it was raised can't say anything newer about it.
    const older = match.since && meeting.meetingDate.getTime() < match.since.getTime();
    if (!row.decision && status !== "DONE" && !older) {
      if (closed) changes.status = "DONE";
      else {
        if (isStartedStatus(row.status) && status !== "IN_PROGRESS") changes.status = "IN_PROGRESS";
        if (due && due.slice(0, 10) !== dueDate?.slice(0, 10)) changes.dueDate = due;
      }
    }
    return {
      ...base,
      state: Object.keys(changes).length ? "update" : "duplicate",
      existing: { kind, id, title, status, dueDate },
      ...(Object.keys(changes).length ? { changes } : {}),
    };
  });
  return { manager: pm.manager, fileName: input.fileName, found: rows.length, candidates };
}

function titleOf(text: string): string {
  return text.length > MAX_TITLE ? `${text.slice(0, MAX_TITLE - 1).trimEnd()}…` : text;
}

export interface ImportResult {
  added: string[];
  addedTasks: string[];
  addedActions: string[];
  addedDecisions: string[];
  updated: string[];
  closed: string[];
  skippedDuplicates: number;
}

// Step 2: what was ticked. New items are linked to the meeting; anything
// worded the same as something already on the project is skipped, so a
// double submit can't add it twice. An update only touches the due date
// and status, and only on this meeting's project.
export async function addMinutesActions(input: {
  meetingId: string;
  fileName: string;
  actions: ImportItem[];
  user: { sub: string; name: string };
}): Promise<ImportResult> {
  const meeting = await prisma.meetingMinutes.findUnique({
    where: { id: input.meetingId },
    select: { id: true, meetingDate: true, projectId: true },
  });
  if (!meeting) throw new Error("Meeting not found");
  const { projectId } = meeting;
  const pm = await managerOf(projectId);
  const known = await onProject(projectId);
  const taken = {
    decision: new Set(known.filter((k) => k.decision).flatMap((k) => k.texts.map(normTitle))),
    action: new Set(known.filter((k) => !k.decision).flatMap((k) => k.texts.map(normTitle))),
  };
  const result: ImportResult = {
    added: [], addedTasks: [], addedActions: [], addedDecisions: [], updated: [], closed: [], skippedDuplicates: 0,
  };

  for (const item of input.actions) {
    if (item.update) {
      const { kind, id, status, dueDate } = item.update;
      const before = known.find((k) => k.kind === kind && k.id === id);
      if (!before || before.status === "DONE" || (!status && !dueDate)) continue;
      const due = dueDate ? { dueDate: new Date(dueDate) } : {};
      if (kind === "task") {
        const task = await prisma.task.findUniqueOrThrow({ where: { id } });
        await prisma.task.update({ where: { id }, data: { ...due, ...(status ? { status } : {}) } });
        if (status === "DONE" && task.recurrence !== "NONE") {
          await createNextOccurrence(task, pm.project.name, input.user.sub, input.user.name);
        }
      } else {
        await prisma.actionItem.update({
          where: { id },
          data: { ...due, ...(status ? { status: status as ActionItemStatus, dateClosed: status === "DONE" ? new Date() : null } : {}) },
        });
      }
      (status === "DONE" ? result.closed : result.updated).push(before.title);
      continue;
    }

    const text = oneLine(item.action);
    const seen = item.destination === "decision" ? taken.decision : taken.action;
    if (seen.has(normTitle(text))) {
      result.skippedDuplicates++;
      continue;
    }
    seen.add(normTitle(text));
    const due = item.dueDate ? new Date(item.dueDate) : null;
    const dueNote = item.dueText && !due ? ` · due: ${item.dueText}` : "";
    if (item.destination === "task") {
      const shared = item.owner && !pm.names.includes(item.owner);
      await prisma.task.create({
        data: {
          projectId,
          title: titleOf(text),
          // The full wording only when the title had to be shortened.
          description: `${text.length > MAX_TITLE ? `${text}\n\n` : ""}Imported from ${input.fileName}${shared ? ` (owner in minutes: ${item.owner})` : ""}${dueNote}`,
          dueDate: due,
          status: item.closed ? "DONE" : "TODO",
          meetingMinutesId: meeting.id,
        },
      });
      result.addedTasks.push(text);
    } else {
      const decision = item.destination === "decision";
      const done = decision || item.closed;
      await prisma.actionItem.create({
        data: {
          projectId,
          type: decision ? "DECISION" : "ACTION",
          title: titleOf(text),
          // The full wording, also used to spot the same action next time.
          description: text,
          ownerName: item.owner || null,
          dueDate: due,
          status: done ? "DONE" : "OPEN",
          dateRaised: meeting.meetingDate,
          dateClosed: done ? meeting.meetingDate : null,
          raisedById: input.user.sub,
          raisedByName: input.user.name,
          notes: `Imported from ${input.fileName}${dueNote}`,
          meetingMinutesId: meeting.id,
        },
      });
      (decision ? result.addedDecisions : result.addedActions).push(text);
    }
    result.added.push(text);
  }

  const some = (n: number, one: string, verb: string) => (n ? `${verb} ${n} ${one}${n === 1 ? "" : "s"}` : null);
  const parts = [
    some(result.addedTasks.length, "task", "added"),
    some(result.addedActions.length, "action", "added"),
    some(result.addedDecisions.length, "decision", "added"),
    some(result.updated.length, "action", "updated"),
    some(result.closed.length, "action", "closed"),
  ].filter(Boolean);
  if (parts.length) {
    await logActivity({
      projectId,
      projectName: pm.project.name,
      userId: input.user.sub,
      userName: input.user.name,
      action: `${parts.join(", ")} from "${input.fileName}"`,
    });
  }
  return result;
}
