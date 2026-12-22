import { recycle } from "../recycleBin";
import { Router } from "express";
import { prisma } from "../prisma";
import { logActivity } from "../activityLog";
import { ChecklistPhase, Prisma } from "@prisma/client";
import { TemplateChecklistItem, applyTemplate, describeAdded } from "../projectSetup";

const router = Router();

interface ItemInput {
  title?: unknown;
  description?: unknown;
  dueOffsetDays?: unknown;
}

function parseItems(raw: unknown): { title: string; description: string | null; dueOffsetDays: number | null }[] {
  if (!Array.isArray(raw)) return [];
  return (raw as ItemInput[])
    .filter((item) => typeof item.title === "string" && item.title.trim())
    .map((item) => ({
      title: (item.title as string).trim(),
      description: typeof item.description === "string" && item.description ? item.description : null,
      dueOffsetDays:
        item.dueOffsetDays === null || item.dueOffsetDays === undefined || item.dueOffsetDays === ""
          ? null
          : Number(item.dueOffsetDays),
    }));
}

const NOTHING_IN_IT = "Add at least one task, milestone or checklist item";
const CHECKLIST_PHASES = ["COMMISSIONING", "HANDOVER", "PROCUREMENT"];

function parseChecklist(value: unknown): TemplateChecklistItem[] {
  if (!Array.isArray(value)) return [];
  return (value as { phase?: unknown; title?: unknown }[])
    .filter((c) => CHECKLIST_PHASES.includes(c?.phase as string) && typeof c.title === "string" && c.title.trim())
    .map((c) => ({ phase: c.phase as ChecklistPhase, title: (c.title as string).trim().slice(0, 200) }))
    .slice(0, 150);
}

router.get("/", async (_req, res) => {
  const templates = await prisma.taskTemplate.findMany({
    orderBy: { name: "asc" },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  res.json(templates);
});

// Optional template extras (3.0): the asset type it suits, and the names
// of milestones it adds.
function parseMilestones(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((m): m is string => typeof m === "string" && m.trim().length > 0)
    .map((m) => m.trim().slice(0, 200))
    .slice(0, 50);
}

router.post("/", async (req, res) => {
  const { name, description, items, assetType, milestones, checklist } = req.body as {
    name?: string;
    description?: string;
    items?: unknown;
    assetType?: string | null;
    milestones?: unknown;
    checklist?: unknown;
  };
  if (typeof name !== "string" || !name.trim()) {
    return res.status(400).json({ error: "Name is required" });
  }
  const parsedItems = parseItems(items);
  if (!parsedItems.length && !parseMilestones(milestones).length && !parseChecklist(checklist).length) {
    return res.status(400).json({ error: NOTHING_IN_IT });
  }

  const template = await prisma.taskTemplate.create({
    data: {
      name: name.trim(),
      description: description || null,
      assetType: typeof assetType === "string" && assetType.trim() ? assetType.trim() : null,
      milestones: parseMilestones(milestones),
      checklist: parseChecklist(checklist) as unknown as Prisma.InputJsonArray,
      createdById: req.user!.sub,
      items: {
        create: parsedItems.map((item, index) => ({ ...item, sortOrder: index })),
      },
    },
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  res.status(201).json(template);
});

router.put("/:id", async (req, res) => {
  const { name, description, items, assetType, milestones, checklist } = req.body as {
    name?: string;
    description?: string;
    items?: unknown;
    assetType?: string | null;
    milestones?: unknown;
    checklist?: unknown;
  };
  const existing = await prisma.taskTemplate.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "Template not found" });

  const data: Record<string, unknown> = {};
  if (name !== undefined) {
    if (typeof name !== "string" || !name.trim()) {
      return res.status(400).json({ error: "Name is required" });
    }
    data.name = name.trim();
  }
  if (description !== undefined) data.description = description || null;
  if (assetType !== undefined) {
    data.assetType = typeof assetType === "string" && assetType.trim() ? assetType.trim() : null;
  }
  if (milestones !== undefined) data.milestones = parseMilestones(milestones);
  if (checklist !== undefined) data.checklist = parseChecklist(checklist);

  // Items are replaced wholesale rather than diffed — a template's item
  // list is small and edited as a batch in the form UI, the same rationale
  // CashFlowEntry's upsert-list endpoint uses for a month's whole set of
  // entries rather than per-item PATCH endpoints.
  if (items !== undefined) {
    const parsedItems = parseItems(items);
    const left = [data.milestones ?? existing.milestones, data.checklist ?? existing.checklist] as unknown[][];
    if (!parsedItems.length && !left.some((l) => l.length)) return res.status(400).json({ error: NOTHING_IN_IT });
    // In one write with the rest, so a failed save can't lose the old items.
    data.items = { deleteMany: {}, create: parsedItems.map((item, index) => ({ ...item, sortOrder: index })) };
  }

  const template = await prisma.taskTemplate.update({
    where: { id: req.params.id },
    data,
    include: { items: { orderBy: { sortOrder: "asc" } } },
  });
  res.json(template);
});

router.delete("/:id", async (req, res) => {
  const existing = await prisma.taskTemplate.findUnique({ where: { id: req.params.id } });
  if (!existing) return res.status(404).json({ error: "Template not found" });
  await recycle("taskTemplate", req.params.id, req.user!);
  res.status(204).send();
});

// Adds the template's tasks, milestones and checklist items to a project.
router.post("/:id/apply", async (req, res) => {
  const { projectId } = req.body as { projectId?: string };
  if (!projectId) return res.status(400).json({ error: "projectId is required" });

  const [template, project] = await Promise.all([
    prisma.taskTemplate.findUnique({ where: { id: req.params.id }, include: { items: { orderBy: { sortOrder: "asc" } } } }),
    prisma.project.findUnique({ where: { id: projectId } }),
  ]);
  if (!template) return res.status(404).json({ error: "Template not found" });
  if (!project) return res.status(404).json({ error: "Project not found" });

  const { tasks, ...added } = await prisma.$transaction((tx) => applyTemplate(tx, template, project, req.user!));
  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `applied task template "${template.name}" (${describeAdded({ ...added, tasks: tasks.length })})`,
  });

  res.status(201).json(tasks);
});

export default router;
