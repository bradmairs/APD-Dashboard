// Starting a project with its milestones, tasks and checklists filled in,
// from a template or from another project.

import { ChecklistPhase, Prisma, Project, TaskTemplate, TaskTemplateItem } from "@prisma/client";
import { Request } from "express";
import { prisma } from "./prisma";
import { canAccessSection } from "./sectionLocks";

type Tx = Prisma.TransactionClient;
type Person = { sub: string; name: string };

export interface TemplateChecklistItem {
  phase: ChecklistPhase;
  title: string;
}

interface Added {
  tasks: number;
  milestones: number;
  checklist: number;
}

const DAY = 24 * 60 * 60 * 1000;

export function describeAdded({ tasks, milestones, checklist }: Added): string {
  const count = (n: number, one: string) => (n ? [`${n} ${one}${n === 1 ? "" : "s"}`] : []);
  return [...count(tasks, "task"), ...count(milestones, "milestone"), ...count(checklist, "checklist item")].join(", ") || "nothing to add";
}

// A task's due date is counted from the project's start: none without one.
export async function applyTemplate(tx: Tx, template: TaskTemplate & { items: TaskTemplateItem[] }, project: Project, by: Person) {
  const start = project.startDate?.getTime();
  const tasks = await tx.task.createManyAndReturn({
    data: template.items.map((item) => ({
      projectId: project.id,
      title: item.title,
      description: item.description,
      dueDate: item.dueOffsetDays !== null && start !== undefined ? new Date(start + item.dueOffsetDays * DAY) : null,
    })),
  });
  // Milestones go after any the project already has.
  const last = await tx.milestone.findFirst({ where: { projectId: project.id }, orderBy: { sortOrder: "desc" }, select: { sortOrder: true } });
  const base = (last?.sortOrder ?? -1) + 1;
  await tx.milestone.createMany({ data: template.milestones.map((taskActivity, i) => ({ projectId: project.id, taskActivity, sortOrder: base + i })) });
  const checklist = template.checklist as unknown as TemplateChecklistItem[];
  await tx.checklistItem.createMany({ data: inOrder(checklist.map((c) => ({ projectId: project.id, phase: c.phase, title: c.title, ...createdBy(by) }))) });
  return { tasks, milestones: template.milestones.length, checklist: checklist.length };
}

const createdBy = (by: Person) => ({ createdById: by.sub, createdByName: by.name });

// Checklists are listed in the order their items were added, so items added
// together need times of their own.
function inOrder<T>(items: T[]): (T & { createdAt: Date })[] {
  const now = Date.now() - items.length;
  return items.map((item, i) => ({ ...item, createdAt: new Date(now + i) }));
}

export const COPY_PARTS = ["milestones", "tasks", "checklists"] as const;
export type CopyPart = (typeof COPY_PARTS)[number];

// The other project's plan, not its progress: everything starts as not done,
// and dates move by as much as the start date does (or are left blank when
// either project has none).
export async function copyPlan(tx: Tx, from: Project, to: Project, parts: CopyPart[], by: Person, procurement: boolean): Promise<Added> {
  const move = from.startDate && to.startDate ? Math.round((to.startDate.getTime() - from.startDate.getTime()) / DAY) * DAY : null;
  const moved = (date: Date | null) => (date && move !== null ? new Date(date.getTime() + move) : null);
  const added: Added = { tasks: 0, milestones: 0, checklist: 0 };
  const where = { projectId: from.id };

  if (parts.includes("milestones")) {
    const milestones = await tx.milestone.findMany({ where, orderBy: { sortOrder: "asc" } });
    await tx.milestone.createMany({
      data: milestones.map((m, sortOrder) => {
        const planned = moved(m.originalCompletion ?? m.forecastedCompletion);
        return { projectId: to.id, wbsItem: m.wbsItem, taskActivity: m.taskActivity, startDate: moved(m.startDate), originalCompletion: planned, forecastedCompletion: planned, sortOrder };
      }),
    });
    added.milestones = milestones.length;
  }
  if (parts.includes("tasks")) {
    // Not the ones that came out of that project's meetings. A repeating
    // task has a copy for each time it was done: one is enough.
    const seen = new Set<string>();
    const tasks = (await tx.task.findMany({ where: { ...where, meetingMinutesId: null }, orderBy: { createdAt: "asc" } })).filter(
      (t) => t.recurrence === "NONE" || (!seen.has(t.title) && seen.add(t.title))
    );
    await tx.task.createMany({
      data: inOrder(tasks.map((t) => ({ projectId: to.id, title: t.title, description: t.description, recurrence: t.recurrence, dueDate: moved(t.dueDate) }))),
    });
    added.tasks = tasks.length;
  }
  if (parts.includes("checklists")) {
    const items = await tx.checklistItem.findMany({ where: { ...where, ...(procurement ? {} : { phase: { not: "PROCUREMENT" } }) }, orderBy: { createdAt: "asc" } });
    await tx.checklistItem.createMany({
      data: inOrder(items.map((c) => ({ projectId: to.id, phase: c.phase, title: c.title, description: c.description, dueDate: moved(c.dueDate), ...createdBy(by) }))),
    });
    added.checklist = items.length;
  }
  return added;
}

type Setup = { error: string } | { run: (tx: Tx, project: Project) => Promise<string> };

// What a new project's form asked it to start from. `run` says what was
// added, for the activity log.
export async function findSetup(req: Request, body: unknown): Promise<Setup> {
  const { templateId, copyFrom } = (body ?? {}) as { templateId?: unknown; copyFrom?: { projectId?: unknown; parts?: unknown } | null };
  const by = req.user!;
  if (typeof templateId === "string" && templateId) {
    const template = await prisma.taskTemplate.findUnique({ where: { id: templateId }, include: { items: { orderBy: { sortOrder: "asc" } } } });
    if (!template) return { error: "That template no longer exists" };
    return {
      run: async (tx, project) => {
        const { tasks, ...added } = await applyTemplate(tx, template, project, by);
        return ` from the template "${template.name}" (${describeAdded({ ...added, tasks: tasks.length })})`;
      },
    };
  }
  if (typeof copyFrom?.projectId === "string" && copyFrom.projectId) {
    const from = await prisma.project.findUnique({ where: { id: copyFrom.projectId } });
    if (!from) return { error: "The project to copy no longer exists" };
    const asked = Array.isArray(copyFrom.parts) ? copyFrom.parts : COPY_PARTS;
    const parts = COPY_PARTS.filter((p) => asked.includes(p));
    const procurement = await canAccessSection(req, from.id, "procurement");
    return { run: async (tx, project) => ` as a copy of "${from.name}" (${describeAdded(await copyPlan(tx, from, project, parts, by, procurement))})` };
  }
  return { run: async () => "" };
}
