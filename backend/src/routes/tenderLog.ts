import { Request, Response, Router } from "express";
import { recycle } from "../recycleBin";
import { prisma } from "../prisma";
import { canAccessSection, lockedResponse } from "../sectionLocks";
import { logActivity } from "../activityLog";

// Questions tenderers asked while a tender was open, and the addenda sent to
// all of them. Shown under each package on the project's Procurement tab.

const KINDS = ["QUERY", "ADDENDUM"];
const noun = (kind: string) => (kind === "ADDENDUM" ? "addendum" : "tenderer query");

function readFields(body: Record<string, unknown>): Record<string, unknown> | string {
  const data: Record<string, unknown> = {};
  if (body.kind !== undefined) {
    if (!KINDS.includes(body.kind as string)) return "Choose query or addendum";
    data.kind = body.kind;
  }
  if (body.subject !== undefined) {
    if (typeof body.subject !== "string" || !body.subject.trim()) return "Say what it's about";
    data.subject = body.subject.trim().slice(0, 500);
  }
  for (const field of ["reference", "detail", "raisedBy", "response"]) {
    const v = body[field];
    if (v !== undefined) data[field] = typeof v === "string" && v.trim() ? v.trim().slice(0, 10_000) : null;
  }
  for (const field of ["date", "responseDate"]) {
    const v = body[field];
    if (v === undefined) continue;
    const date = v ? new Date(v as string) : null;
    if (date ? Number.isNaN(date.getTime()) : field === "date") return "Give a valid date";
    data[field] = date;
  }
  return data;
}

// GET /api/projects/:id/tender-log
export const projectTenderLogRouter = Router({ mergeParams: true });
projectTenderLogRouter.get("/", async (req: Request<{ id: string }>, res: Response) => {
  res.json(
    await prisma.tenderLogEntry.findMany({
      where: { tenderPackage: { projectId: req.params.id } },
      orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    })
  );
});

// POST /api/tender-packages/:id/log
export const packageTenderLogRouter = Router({ mergeParams: true });
packageTenderLogRouter.post("/", async (req: Request<{ id: string }>, res: Response) => {
  const pkg = await prisma.tenderPackage.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!pkg) return res.status(404).json({ error: "Tender package not found" });
  if (!(await canAccessSection(req, pkg.projectId, "procurement"))) return lockedResponse(res);
  const fields = readFields({ kind: "", subject: "", date: null, ...(req.body as Record<string, unknown>) });
  if (typeof fields === "string") return res.status(400).json({ error: fields });
  const entry = await prisma.tenderLogEntry.create({
    data: {
      ...(fields as { kind: "QUERY" | "ADDENDUM"; subject: string; date: Date }),
      tenderPackageId: pkg.id,
      createdById: req.user!.sub,
      createdByName: req.user!.name,
    },
  });
  await logActivity({
    projectId: pkg.project.id,
    projectName: pkg.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `recorded a ${entry.kind === "ADDENDUM" ? "tender addendum" : "tenderer query"} on "${pkg.title}"`,
  });
  res.status(201).json(entry);
});

// PUT/DELETE /api/tender-log/:id
export const tenderLogRouter = Router();

async function load(req: Request<{ id: string }>, res: Response) {
  const entry = await prisma.tenderLogEntry.findUnique({
    where: { id: req.params.id },
    include: { tenderPackage: { select: { title: true, project: { select: { id: true, name: true } } } } },
  });
  if (!entry) {
    res.status(404).json({ error: "That's been deleted" });
    return null;
  }
  if (!(await canAccessSection(req, entry.tenderPackage.project.id, "procurement"))) {
    lockedResponse(res);
    return null;
  }
  const { project, title } = entry.tenderPackage;
  const note = (verb: string) =>
    logActivity({
      projectId: project.id,
      projectName: project.name,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: `${verb} the ${noun(entry.kind)} "${entry.subject}" on tender "${title}"`,
    });
  return { note };
}

tenderLogRouter.put("/:id", async (req, res) => {
  const found = await load(req, res);
  if (!found) return;
  const fields = readFields(req.body as Record<string, unknown>);
  if (typeof fields === "string") return res.status(400).json({ error: fields });
  const entry = await prisma.tenderLogEntry.update({ where: { id: req.params.id }, data: fields });
  await found.note("updated");
  res.json(entry);
});

tenderLogRouter.delete("/:id", async (req, res) => {
  const found = await load(req, res);
  if (!found) return;
  await found.note("deleted");
  await recycle("tenderLogEntry", req.params.id, req.user!);
  res.status(204).send();
});
