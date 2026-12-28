import { Request, Router } from "express";
import type { RecycledItem } from "@prisma/client";
import { prisma } from "../prisma";
import { KEEP_DAYS, RestoreError, nounFor, purge, restore } from "../recycleBin";
import { hiddenProjectIds } from "../sectionLocks";
import { logActivity } from "../activityLog";

// The recycle bin (Admin and members; viewers can't restore).
const router = Router();

// Deleting these is limited to their owner or an admin, so restoring is too.
const OWNED = ["Project", "MonthlyReport", "ToolSuggestion", "TrimLink"];
// Behind the Procurement & Tendering password (sectionLocks.ts).
const PROCUREMENT = ["TenderPackage", "TenderSubmission", "TenderLogEntry", "ChecklistItem"];

type Listed = Omit<RecycledItem, "data">;

// Which of these the user may see and restore.
async function allowed(req: Request, items: Listed[]): Promise<Listed[]> {
  const admin = req.user!.role === "ADMIN";
  const mine = items.filter((i) => admin || !OWNED.includes(i.model) || i.deletedById === req.user!.sub);
  if (!mine.some((i) => PROCUREMENT.includes(i.model))) return mine;
  const hidden = await hiddenProjectIds(req, "procurement");
  const there = new Set(
    (await prisma.project.findMany({ where: { id: { in: mine.map((i) => i.projectId ?? "") } }, select: { id: true } })).map((p) => p.id)
  );
  // A deleted project took its lock with it; only admins see inside that.
  return mine.filter((i) => !PROCUREMENT.includes(i.model) || (!hidden.has(i.projectId ?? "") && (admin || there.has(i.projectId ?? ""))));
}

const omit = { data: true } as const;

router.get("/", async (req, res) => {
  const items = await prisma.recycledItem.findMany({ omit, orderBy: { deletedAt: "desc" }, take: 1000 });
  const projects = new Set((await prisma.project.findMany({ select: { id: true } })).map((p) => p.id));
  res.json({
    keepDays: KEEP_DAYS,
    items: (await allowed(req, items)).map((i) => ({
      id: i.id, kind: nounFor(i.model), label: i.label, projectId: i.projectId, projectName: i.projectName,
      deletedByName: i.deletedByName, deletedAt: i.deletedAt,
      goesOn: new Date(i.deletedAt.getTime() + KEEP_DAYS * 86_400_000),
      projectDeleted: i.model !== "Project" && !!i.projectId && !projects.has(i.projectId),
    })),
  });
});

// By its id in the bin, or (for Undo, straight after deleting) by the
// deleted record's own id.
async function find(req: Request) {
  const id = String(req.params.id);
  const item = await prisma.recycledItem.findFirst({ where: { OR: [{ id }, { recordId: id }] }, orderBy: { deletedAt: "desc" } });
  return item && (await allowed(req, [item])).length ? item : null;
}

router.post("/:id/restore", async (req, res) => {
  const item = await find(req);
  if (!item) return res.status(404).json({ error: "That's no longer in the recycle bin." });
  try {
    await restore(item);
  } catch (err) {
    if (err instanceof RestoreError) return res.status(409).json({ error: err.message });
    throw err;
  }
  await logActivity({
    projectId: item.projectId,
    projectName: item.projectName ?? "General",
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `restored the ${nounFor(item.model).replace(/^[A-Z](?![A-Z])/, (c) => c.toLowerCase())} "${item.label}"`,
  });
  res.json({ projectId: item.projectId });
});

router.delete("/:id", async (req, res) => {
  if (req.user!.role !== "ADMIN") return res.status(403).json({ error: "Only an admin can delete something for good." });
  const item = await find(req);
  if (!item) return res.status(404).json({ error: "That's no longer in the recycle bin." });
  await purge([item]);
  res.status(204).send();
});

export default router;
