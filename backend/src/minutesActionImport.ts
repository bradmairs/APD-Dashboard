import mammoth from "mammoth";
import { prisma } from "./prisma";
import { logActivity } from "./activityLog";
import { extractActionRows, isClosedStatus, ownerMatches, parseDueDate } from "./minutesActions";

// Importing the actions from a Word minutes document is two steps, so the
// project manager confirms before anything is added:
//   1. preview — when the .docx is attached to a meeting, read its action
//      table and list every action (see minutesActions.ts), each routed:
//      the project manager's own actions go to the project's Tasks, and
//      everyone else's go to Actions & Decisions, owned by that person;
//   2. add — the actions the PM ticked are created, linked to the meeting.

export type ActionDestination = "task" | "action";

export interface ActionCandidate {
  action: string;
  // The owner as written in the minutes, e.g. "Brad Mairs / Lachlan McGregor".
  ownerInMinutes: string;
  dueText: string;
  dueDate: string | null;
  // "task" when the project manager is one of the owners, else "action".
  destination: ActionDestination;
  // "new" can be added; "duplicate" is already on the project; "closed" is
  // marked done in the minutes. Only "new" ones are ticked by default.
  state: "new" | "duplicate" | "closed";
}

export interface ActionImportPreview {
  // The project manager the owners were matched against, or null when the
  // project has none set.
  manager: string | null;
  fileName: string;
  // Rows found in the document's action table(s).
  found: number;
  candidates: ActionCandidate[];
  // Kept for older clients: always 0 now that others' actions are offered.
  skippedOthers: number;
}

const MAX_TITLE = 200;

function normTitle(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function oneLine(text: string): string {
  return text.replace(/\s*\n\s*/g, " ").trim();
}

function textsOf(rows: { title: string; description: string | null }[]): Set<string> {
  return new Set(
    rows.flatMap((a) => [
      normTitle(a.title),
      // A task keeps the wording as its first paragraph, then the import note.
      ...(a.description ? [normTitle(a.description), normTitle(a.description.split("\n\n")[0])] : []),
    ])
  );
}

// What's already on the project, per destination, so an action isn't added
// twice (the same wording is checked against both lists, since a PM may
// have moved one by hand).
async function existingTexts(projectId: string): Promise<Set<string>> {
  const [actions, tasks] = await Promise.all([
    prisma.actionItem.findMany({ where: { projectId }, select: { title: true, description: true } }),
    prisma.task.findMany({ where: { projectId }, select: { title: true, description: true } }),
  ]);
  const all = textsOf(actions);
  for (const t of textsOf(tasks)) all.add(t);
  return all;
}

async function managerOf(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      projectManager: true,
      projectManagerUser: { select: { name: true } },
    },
  });
  if (!project) return null;
  const names = [project.projectManager, project.projectManagerUser?.name].filter(
    (n): n is string => !!n
  );
  return { project, names, manager: names[0] ?? null };
}

// Step 1: every action in the document, routed, nothing created.
export async function previewMinutesActions(input: {
  projectId: string;
  filePath: string;
  fileName: string;
}): Promise<ActionImportPreview> {
  const pm = await managerOf(input.projectId);
  const preview: ActionImportPreview = {
    manager: pm?.manager ?? null,
    fileName: input.fileName,
    found: 0,
    candidates: [],
    skippedOthers: 0,
  };
  if (!pm) return preview;

  const { value: html } = await mammoth.convertToHtml({ path: input.filePath });
  const rows = extractActionRows(html);
  preview.found = rows.length;
  if (!pm.manager || rows.length === 0) return preview;

  const allOwners = rows.map((r) => r.owner);
  const existing = await existingTexts(pm.project.id);
  for (const row of rows) {
    const text = oneLine(row.action);
    const due = parseDueDate(row.due);
    preview.candidates.push({
      action: text,
      ownerInMinutes: row.owner,
      dueText: row.due,
      dueDate: due ? due.toISOString() : null,
      destination: ownerMatches(row.owner, pm.names, allOwners) ? "task" : "action",
      state: isClosedStatus(row.status) ? "closed" : existing.has(normTitle(text)) ? "duplicate" : "new",
    });
  }
  return preview;
}

function titleOf(text: string): string {
  return text.length > MAX_TITLE ? `${text.slice(0, MAX_TITLE - 1).trimEnd()}…` : text;
}

// Step 2: add the actions the project manager ticked, linked to the
// meeting. The PM's own become Tasks; others' become Actions & Decisions
// owned by the person named in the minutes. The destination is worked out
// again here (not trusted from the client). Anything already on the
// project is skipped, so a double submit can't duplicate them.
export async function addMinutesActions(input: {
  meetingId: string;
  fileName: string;
  actions: { action: string; ownerInMinutes: string; dueText: string }[];
  user: { sub: string; name: string };
}): Promise<{ added: string[]; addedTasks: string[]; addedActions: string[]; skippedDuplicates: number }> {
  const meeting = await prisma.meetingMinutes.findUnique({
    where: { id: input.meetingId },
    select: { id: true, meetingDate: true, projectId: true },
  });
  if (!meeting) throw new Error("Meeting not found");
  const pm = await managerOf(meeting.projectId);
  if (!pm?.manager) throw new Error("This project has no Project Manager set");

  const existing = await existingTexts(meeting.projectId);
  const allOwners = input.actions.map((a) => a.ownerInMinutes);
  const addedTasks: string[] = [];
  const addedActions: string[] = [];
  let skippedDuplicates = 0;
  for (const item of input.actions) {
    const text = oneLine(item.action);
    if (!text) continue;
    if (existing.has(normTitle(text))) {
      skippedDuplicates++;
      continue;
    }
    existing.add(normTitle(text));
    const due = parseDueDate(item.dueText);
    const owner = item.ownerInMinutes.trim();
    const dueNote = item.dueText.trim() && !due ? ` · due: ${item.dueText.trim()}` : "";
    if (ownerMatches(owner, pm.names, allOwners)) {
      const shared = owner && owner !== pm.manager;
      await prisma.task.create({
        data: {
          projectId: meeting.projectId,
          title: titleOf(text),
          // The full wording only when the title had to be shortened.
          description: `${text.length > MAX_TITLE ? `${text}\n\n` : ""}Imported from ${input.fileName}${shared ? ` (owner in minutes: ${owner})` : ""}${dueNote}`,
          dueDate: due,
          status: "TODO",
          meetingMinutesId: meeting.id,
        },
      });
      addedTasks.push(text);
    } else {
      await prisma.actionItem.create({
        data: {
          projectId: meeting.projectId,
          type: "ACTION",
          title: titleOf(text),
          // The full wording, also used to spot the same action next time.
          description: text,
          ownerName: owner ? owner.slice(0, 200) : null,
          dueDate: due,
          status: "OPEN",
          dateRaised: meeting.meetingDate,
          raisedById: input.user.sub,
          raisedByName: input.user.name,
          notes: `Imported from ${input.fileName}${dueNote}`,
          meetingMinutesId: meeting.id,
        },
      });
      addedActions.push(text);
    }
  }

  const total = addedTasks.length + addedActions.length;
  if (total > 0) {
    const parts = [
      addedTasks.length ? `${addedTasks.length} task${addedTasks.length === 1 ? "" : "s"} for ${pm.manager}` : null,
      addedActions.length
        ? `${addedActions.length} action${addedActions.length === 1 ? "" : "s"} for others`
        : null,
    ].filter(Boolean);
    await logActivity({
      projectId: pm.project.id,
      projectName: pm.project.name,
      userId: input.user.sub,
      userName: input.user.name,
      action: `imported ${parts.join(" and ")} from "${input.fileName}"`,
    });
  }
  return { added: [...addedTasks, ...addedActions], addedTasks, addedActions, skippedDuplicates };
}
