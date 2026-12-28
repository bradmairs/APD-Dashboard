import { recycle } from "../recycleBin";
import { Request, Response, Router } from "express";
import { Prisma, TenderMethod, TenderStatus } from "@prisma/client";
import { prisma } from "../prisma";
import { slim } from "../portfolioLists";
import { canAccessSection, hiddenProjectIds, lockedResponse } from "../sectionLocks";
import { describeTenderPackageUpdate, logActivity } from "../activityLog";
import { packageTenderSubmissionsRouter } from "./tenderSubmissions";
import { packageTenderLogRouter } from "./tenderLog";
import { membersToScore, readCriteria, readPanel } from "../tenderFields";
import { packagePanelScoresRouter } from "./panelScores";
import { awardApprovals, awardNotApproved, closeAwardRequests } from "../tenderApproval";
import { tenderDefaults } from "../tenderDefaults";

const METHODS = ["OPEN", "SELECTIVE", "DIRECT_ENGAGE", "EXPRESSION_OF_INTEREST"];
const STATUSES = ["PLANNED", "ISSUED", "EVALUATION", "AWARDED", "CANCELLED"];

function parseDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined;
  return value ? new Date(value as string) : null;
}

function parseDecimal(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function parseInt_(value: unknown): number | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : undefined;
}

// The fields for running the tender (dates, evaluation, panel), when present
// in the body. Returns the data to write, or a message saying what's wrong.
function readRunningFields(body: Record<string, unknown>): Record<string, unknown> | string {
  const data: Record<string, unknown> = {};
  for (const [field, label] of [["siteBriefingDate", "site briefing"], ["targetAwardDate", "target award"]]) {
    const date = parseDate(body[field]);
    if (date === undefined) continue;
    if (date && Number.isNaN(date.getTime())) return `The ${label} date isn't a date`;
    data[field] = date;
  }
  if (body.validityDays !== undefined) {
    const days = parseInt_(body.validityDays);
    if (days === undefined || (days !== null && (days < 1 || days > 1000))) return "Validity must be between 1 and 1000 days";
    data.validityDays = days;
  }
  for (const [field, read] of [["criteria", readCriteria], ["panel", readPanel]] as const) {
    if (body[field] === undefined) continue;
    const value = read(body[field]);
    if (typeof value === "string") return value;
    data[field] = value;
  }
  if (body.recommendationReason !== undefined) {
    data.recommendationReason = typeof body.recommendationReason === "string" && body.recommendationReason.trim() ? body.recommendationReason : null;
  }
  return data;
}

const projectTenderPackagesRouter = Router({ mergeParams: true });

type ProjectParams = { id: string };

projectTenderPackagesRouter.get(
  "/",
  async (req: Request<ProjectParams>, res: Response) => {
    const packages = await prisma.tenderPackage.findMany({
      where: { projectId: req.params.id },
      orderBy: { createdAt: "desc" },
    });
    res.json(packages);
  }
);

projectTenderPackagesRouter.post(
  "/",
  async (req: Request<ProjectParams>, res: Response) => {
    const project = await prisma.project.findUnique({ where: { id: req.params.id } });
    if (!project) return res.status(404).json({ error: "Project not found" });

    const {
      packageNumber,
      title,
      description,
      method,
      status,
      dateIssued,
      closingDate,
      submissionsReceived,
      estimatedValue,
      awardedTo,
      awardedValue,
      dateAwarded,
      notes,
    } = req.body as Record<string, unknown>;

    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "Title is required" });
    }
    if (method !== undefined && !METHODS.includes(method as string)) {
      return res.status(400).json({ error: "Invalid tender method" });
    }
    if (status !== undefined && !STATUSES.includes(status as string)) {
      return res.status(400).json({ error: "Invalid tender status" });
    }

    const parsedSubmissions = parseInt_(submissionsReceived ?? null);
    if (parsedSubmissions === undefined) {
      return res.status(400).json({ error: "Submissions received must be a number" });
    }
    const parsedEstimatedValue = parseDecimal(estimatedValue ?? null);
    if (parsedEstimatedValue === undefined) {
      return res.status(400).json({ error: "Estimated value must be a number" });
    }
    const parsedAwardedValue = parseDecimal(awardedValue ?? null);
    if (parsedAwardedValue === undefined) {
      return res.status(400).json({ error: "Awarded value must be a number" });
    }

    const running = readRunningFields(req.body as Record<string, unknown>);
    if (typeof running === "string") return res.status(400).json({ error: running });

    const resolvedStatus = (status as TenderStatus) ?? "PLANNED";

    const tenderPackage = await prisma.tenderPackage.create({
      data: {
        ...running,
        projectId: req.params.id,
        packageNumber: (packageNumber as string) || null,
        title: title.trim(),
        description: (description as string) || null,
        method: (method as TenderMethod) ?? "OPEN",
        status: resolvedStatus,
        dateIssued: parseDate(dateIssued) ?? null,
        closingDate: parseDate(closingDate) ?? null,
        submissionsReceived: parsedSubmissions,
        estimatedValue: parsedEstimatedValue,
        awardedTo: (awardedTo as string) || null,
        awardedValue: parsedAwardedValue,
        dateAwarded:
          resolvedStatus === "AWARDED" ? parseDate(dateAwarded) ?? new Date() : null,
        notes: (notes as string) || null,
        managedById: req.user!.sub,
        managedByName: req.user!.name,
      },
    });

    await logActivity({
      projectId: project.id,
      projectName: project.name,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: `raised tender package "${tenderPackage.title}"`,
    });

    res.status(201).json(tenderPackage);
  }
);

export const tenderPackagesRouter = Router();

tenderPackagesRouter.use("/:id/submissions", packageTenderSubmissionsRouter);
tenderPackagesRouter.use("/:id/log", packageTenderLogRouter);
tenderPackagesRouter.use("/:id/panel-scores", packagePanelScoresRouter);

// The starter criteria and the time allowed to award (Admin settings).
tenderPackagesRouter.get("/defaults", async (_req, res) => {
  res.json(await tenderDefaults());
});

// Every tender with what's needed to say what each one needs next, for the
// Tenders page.
tenderPackagesRouter.get("/pipeline", async (req, res) => {
  const hidden = await hiddenProjectIds(req, "procurement");
  const packages = await prisma.tenderPackage.findMany({
    omit: slim("TenderPackage", ["criteria", "panel", "managedByName"]),
    where: hidden.size ? { projectId: { notIn: [...hidden] } } : undefined,
    orderBy: { createdAt: "desc" },
    include: {
      project: { select: { id: true, name: true, projectManager: true, contracts: { select: { partyName: true, tenderPackageId: true } } } },
      submissions: { omit: { notes: true }, include: { panelScores: { select: { tenderSubmissionId: true, memberId: true, scores: true } } } },
      log: { select: { kind: true, responseDate: true } },
    },
  });
  // `omit` is built at run time, so its type loses the id.
  const idOf = (p: object) => (p as { id: string }).id;
  const [approvals, { marketToAwardMonths }] = await Promise.all([awardApprovals(packages.map(idOf)), tenderDefaults()]);
  res.json({
    packages: packages.map((p) => {
      const latest = approvals.get(idOf(p));
      return {
        ...p,
        // How many are still to score, never what anyone gave.
        submissions: p.submissions.map(({ panelScores: _, ...s }) => s),
        panelToScore: membersToScore(p as unknown as { criteria: unknown; panel: unknown }, p.submissions, p.submissions.flatMap((s) => s.panelScores)).length,
        approval: latest ? { status: latest.status, approverName: latest.approverName, subjectId: latest.subjectId, amount: latest.amount } : null,
      };
    }),
    marketToAwardMonths,
    // Projects left out because their procurement section is locked.
    lockedProjects: hidden.size,
  });
});

// Every tender package across every project, for the portfolio-wide Active
// Tenders panel on the dashboard — avoids one request per project.
tenderPackagesRouter.get("/", async (req, res) => {
  const hidden = await hiddenProjectIds(req, "procurement");
  const packages = await prisma.tenderPackage.findMany({
    omit: slim("TenderPackage"),
    where: hidden.size ? { projectId: { notIn: [...hidden] } } : undefined,
    orderBy: { createdAt: "desc" },
    include: { project: { select: { id: true, name: true } } },
  });
  res.json(packages);
});

tenderPackagesRouter.put("/:id", async (req, res) => {
  const before = await prisma.tenderPackage.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!before) return res.status(404).json({ error: "Tender package not found" });
  if (!(await canAccessSection(req, before.project.id, "procurement"))) return lockedResponse(res);

  const {
    packageNumber,
    title,
    description,
    method,
    status,
    dateIssued,
    closingDate,
    submissionsReceived,
    estimatedValue,
    awardedTo,
    awardedValue,
    dateAwarded,
    notes,
  } = req.body as Record<string, unknown>;

  const running = readRunningFields(req.body as Record<string, unknown>);
  if (typeof running === "string") return res.status(400).json({ error: running });
  const data: Record<string, unknown> = { ...running };

  if (packageNumber !== undefined) data.packageNumber = packageNumber || null;
  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "Title is required" });
    }
    data.title = title.trim();
  }
  if (description !== undefined) data.description = description || null;
  if (method !== undefined) {
    if (!METHODS.includes(method as string)) {
      return res.status(400).json({ error: "Invalid tender method" });
    }
    data.method = method;
  }

  const issuedDate = parseDate(dateIssued);
  if (issuedDate !== undefined) data.dateIssued = issuedDate;
  const closeDate = parseDate(closingDate);
  if (closeDate !== undefined) data.closingDate = closeDate;

  if (submissionsReceived !== undefined) {
    const parsed = parseInt_(submissionsReceived);
    if (parsed === undefined) {
      return res.status(400).json({ error: "Submissions received must be a number" });
    }
    data.submissionsReceived = parsed;
  }
  if (estimatedValue !== undefined) {
    const parsed = parseDecimal(estimatedValue);
    if (parsed === undefined) {
      return res.status(400).json({ error: "Estimated value must be a number" });
    }
    data.estimatedValue = parsed;
  }
  if (awardedTo !== undefined) data.awardedTo = awardedTo || null;
  if (awardedValue !== undefined) {
    const parsed = parseDecimal(awardedValue);
    if (parsed === undefined) {
      return res.status(400).json({ error: "Awarded value must be a number" });
    }
    data.awardedValue = parsed;
  }
  if (notes !== undefined) data.notes = notes || null;

  if (status !== undefined) {
    if (!STATUSES.includes(status as string)) {
      return res.status(400).json({ error: "Invalid tender status" });
    }
    if (status === "AWARDED" && before.status !== "AWARDED") {
      return res.status(400).json({ error: "Use Award on the tender, so its approval is checked" });
    }
    data.status = status;
    if (status !== before.status) {
      const explicitAwardedDate = parseDate(dateAwarded);
      data.dateAwarded =
        status === "AWARDED" ? explicitAwardedDate ?? new Date() : null;
    }
  }

  try {
    const tenderPackage = await prisma.tenderPackage.update({
      where: { id: req.params.id },
      data,
    });
    await logActivity({
      projectId: before.project.id,
      projectName: before.project.name,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: describeTenderPackageUpdate(before, data),
    });
    if (data.status === "CANCELLED") await closeAwardRequests(before.id);
    res.json(tenderPackage);
  } catch (err) {
    res.status(400).json({ error: "Unable to update tender package" });
  }
});

// The contract record for an awarded tender, filled in from the award.
function contractData(
  body: Record<string, unknown>,
  award: { packageId: string; projectId: string; partyName: string; value: number | null },
  user: { sub: string; name: string }
): Prisma.ContractRecordUncheckedCreateInput | string {
  if (body.partyType !== "CONTRACTOR" && body.partyType !== "CONSULTANT") return "Choose contractor or consultant";
  const text = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim().slice(0, 500) : null);
  const contingency = parseDecimal(body.contingency ?? null);
  const provisionalItemsValue = parseDecimal(body.provisionalItemsValue ?? null);
  if (contingency === undefined || provisionalItemsValue === undefined) return "Contingency and provisional items must be numbers";
  return {
    projectId: award.projectId,
    tenderPackageId: award.packageId,
    partyType: body.partyType,
    partyName: award.partyName,
    contractValue: award.value,
    contingency,
    provisionalItemsValue,
    contractNumber: text(body.contractNumber),
    contractForm: text(body.contractForm),
    poNumber: text(body.poNumber),
    approvalDocRef: text(body.approvalDocRef),
    addedById: user.sub,
    addedByName: user.name,
  };
}

async function loadForAward(req: Request<{ id: string }>, res: Response) {
  const pkg = await prisma.tenderPackage.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } }, submissions: true },
  });
  if (!pkg) {
    res.status(404).json({ error: "Tender package not found" });
    return null;
  }
  if (!(await canAccessSection(req, pkg.projectId, "procurement"))) {
    lockedResponse(res);
    return null;
  }
  return pkg;
}

// POST /api/tender-packages/:id/award
// { submissionId | tendererName, awardedValue, dateAwarded, recommendationReason, approvalRef, contract: {…} | null }
// Needs an approval under Approvals, or approvalRef saying where else it was approved.
// Awards the tender and, when asked, adds its contract record: both or neither.
tenderPackagesRouter.post("/:id/award", async (req: Request<{ id: string }>, res: Response) => {
  const pkg = await loadForAward(req, res);
  if (!pkg) return;
  const body = req.body as Record<string, unknown>;
  const submission = body.submissionId ? pkg.submissions.find((s) => s.id === body.submissionId) : undefined;
  if (body.submissionId && !submission) return res.status(400).json({ error: "That tenderer isn't on this package" });
  const awardedTo = submission?.tendererName ?? (typeof body.tendererName === "string" ? body.tendererName.trim().slice(0, 300) : "");
  if (!awardedTo) return res.status(400).json({ error: "Choose who it's awarded to" });
  const awardedValue = parseDecimal(body.awardedValue ?? null);
  if (awardedValue === undefined || (awardedValue ?? 0) < 0) return res.status(400).json({ error: "Awarded value must be a positive number" });
  const dateAwarded = parseDate(body.dateAwarded) ?? new Date();
  if (Number.isNaN(dateAwarded.getTime())) return res.status(400).json({ error: "The award date isn't a date" });
  const running = readRunningFields({ recommendationReason: body.recommendationReason });
  if (typeof running === "string") return res.status(400).json({ error: running });
  const approvalRef = typeof body.approvalRef === "string" && body.approvalRef.trim() ? body.approvalRef.trim().slice(0, 500) : null;
  if (!approvalRef && pkg.status !== "AWARDED") {
    const why = awardNotApproved((await awardApprovals([pkg.id])).get(pkg.id), submission?.id ?? null, awardedValue);
    if (why) return res.status(400).json({ error: why });
  }
  const contract = body.contract
    ? contractData({ ...(body.contract as Record<string, unknown>), ...(approvalRef ? { approvalDocRef: approvalRef } : {}) }, { packageId: pkg.id, projectId: pkg.projectId, partyName: awardedTo, value: awardedValue }, req.user!)
    : null;
  if (typeof contract === "string") return res.status(400).json({ error: contract });

  const awarded = await prisma.$transaction(async (db) => {
    // Claimed first, so two people awarding at once can't both add a contract.
    const { count } = await db.tenderPackage.updateMany({
      where: { id: pkg.id, status: { not: "AWARDED" } },
      data: { ...running, status: "AWARDED", awardedTo, awardedValue, dateAwarded, awardApprovalRef: approvalRef },
    });
    if (!count) return false;
    if (submission && !pkg.submissions.some((s) => s.recommended)) {
      await db.tenderSubmission.update({ where: { id: submission.id }, data: { recommended: true } });
    }
    if (contract) await db.contractRecord.create({ data: contract });
    return true;
  });
  if (!awarded) return res.status(409).json({ error: "This tender has already been awarded" });
  await closeAwardRequests(pkg.id);
  const log = { projectId: pkg.project.id, projectName: pkg.project.name, userId: req.user!.sub, userName: req.user!.name };
  await logActivity({ ...log, action: `awarded tender package "${pkg.title}" to ${awardedTo}` });
  if (contract) await logActivity({ ...log, action: `added a contract with "${awardedTo}" from the tender` });
  res.json(await prisma.tenderPackage.findUnique({ where: { id: pkg.id } }));
});

// POST /api/tender-packages/:id/contract — the contract record for one already awarded.
tenderPackagesRouter.post("/:id/contract", async (req: Request<{ id: string }>, res: Response) => {
  const pkg = await loadForAward(req, res);
  if (!pkg) return;
  if (pkg.status !== "AWARDED" || !pkg.awardedTo) return res.status(400).json({ error: "Award the tender first" });
  const contract = contractData(
    (req.body ?? {}) as Record<string, unknown>,
    { packageId: pkg.id, projectId: pkg.projectId, partyName: pkg.awardedTo, value: pkg.awardedValue === null ? null : Number(pkg.awardedValue) },
    req.user!
  );
  if (typeof contract === "string") return res.status(400).json({ error: contract });
  if (await prisma.contractRecord.findFirst({ where: { tenderPackageId: pkg.id }, select: { id: true } })) {
    return res.status(409).json({ error: "This tender already has a contract record" });
  }
  const created = await prisma.contractRecord.create({ data: contract });
  await logActivity({
    projectId: pkg.project.id,
    projectName: pkg.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `added a contract with "${pkg.awardedTo}" from the tender`,
  });
  res.status(201).json(created);
});

tenderPackagesRouter.delete("/:id", async (req, res) => {
  const tenderPackage = await prisma.tenderPackage.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!tenderPackage) return res.status(404).json({ error: "Tender package not found" });
  if (!(await canAccessSection(req, tenderPackage.project.id, "procurement"))) return lockedResponse(res);

  await logActivity({
    projectId: tenderPackage.project.id,
    projectName: tenderPackage.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `deleted the tender package "${tenderPackage.title}"`,
  });
  await recycle("tenderPackage", req.params.id, req.user!);
  await closeAwardRequests(req.params.id);
  res.status(204).send();
});

export default projectTenderPackagesRouter;
