import { recycle } from "../recycleBin";
import { Request, Response, Router } from "express";
import { prisma } from "../prisma";
import { logActivity } from "../activityLog";
import { canAccessSection, isProcurementActivity } from "../sectionLocks";

// The History tab: a scrollable timeline of everything dated on a project,
// and its key amendments (budget, contract, schedule and people changes).

type Params = { id: string };

export interface TimelineEvent {
  id: string;
  date: string;
  // The lane it's drawn in.
  lane: "project" | "milestones" | "contracts" | "changes" | "site" | "documents" | "procurement" | "activity";
  title: string;
  detail?: string | null;
  // Where it lives on the project page.
  tab?: string;
  // planned = a future/target date rather than something that happened.
  planned?: boolean;
}

function iso(d: Date | null | undefined): string | null {
  return d ? d.toISOString() : null;
}

export async function buildTimeline(req: Request, projectId: string): Promise<TimelineEvent[]> {
  const showProcurement = await canAccessSection(req, projectId, "procurement");
  const where = { projectId };
  const [
    project, milestones, tasks, contracts, variations, eots, delays, claims, rfis, visits,
    meetings, reports, permits, correspondence, amendments, tenders, activity,
  ] = await Promise.all([
    prisma.project.findUnique({ where: { id: projectId } }),
    prisma.milestone.findMany({ where }),
    prisma.task.findMany({ where }),
    prisma.contractRecord.findMany({ where }),
    prisma.variation.findMany({ where }),
    prisma.eotClaim.findMany({ where }),
    prisma.delay.findMany({ where }),
    prisma.paymentClaim.findMany({ where }),
    prisma.rfi.findMany({ where }),
    prisma.siteVisit.findMany({ where }),
    prisma.meetingMinutes.findMany({ where }),
    prisma.monthlyReport.findMany({ where }),
    prisma.permit.findMany({ where }),
    prisma.correspondence.findMany({ where }),
    prisma.projectAmendment.findMany({ where }),
    showProcurement ? prisma.tenderPackage.findMany({ where }) : Promise.resolve([]),
    prisma.activityLog.findMany({ where, orderBy: { createdAt: "desc" }, take: 500 }),
  ]);
  if (!project) return [];
  const now = Date.now();
  const out: TimelineEvent[] = [];
  const add = (e: Omit<TimelineEvent, "date"> & { date: Date | null | undefined }) => {
    const date = iso(e.date);
    if (!date) return;
    out.push({ ...e, date, planned: e.planned ?? new Date(date).getTime() > now });
  };

  add({ id: `p-created`, date: project.createdAt, lane: "project", title: "Project added to the dashboard" });
  add({ id: `p-start`, date: project.startDate, lane: "project", title: "Project start", tab: "overview" });
  add({ id: `p-target`, date: project.targetCompletionDate, lane: "project", title: "Approved completion target", planned: true });
  add({ id: `p-actual`, date: project.actualCompletionDate, lane: "project", title: "Project completed" });

  for (const m of milestones) {
    if (m.actualCompletion) {
      add({ id: `m-${m.id}-a`, date: m.actualCompletion, lane: "milestones", title: `${m.taskActivity} completed`, tab: "schedule" });
    } else if (m.forecastedCompletion || m.originalCompletion) {
      add({
        id: `m-${m.id}-f`,
        date: m.forecastedCompletion ?? m.originalCompletion,
        lane: "milestones",
        title: `${m.taskActivity} due`,
        detail: `${m.percentComplete}% complete`,
        tab: "schedule",
        planned: true,
      });
    }
    if (m.startDate) add({ id: `m-${m.id}-s`, date: m.startDate, lane: "milestones", title: `${m.taskActivity} starts`, tab: "schedule" });
  }
  for (const t of tasks) {
    if (t.status === "DONE") add({ id: `t-${t.id}`, date: t.updatedAt, lane: "milestones", title: `Task done: ${t.title}`, tab: "schedule" });
    else if (t.dueDate) add({ id: `t-${t.id}`, date: t.dueDate, lane: "milestones", title: `Task due: ${t.title}`, tab: "schedule", planned: true });
  }
  for (const c of contracts) {
    const name = [c.contractNumber, c.partyName].filter(Boolean).join(" · ");
    add({ id: `c-${c.id}-e`, date: c.executionDate, lane: "contracts", title: `Contract executed: ${name}`, detail: c.contractForm, tab: "budget" });
    add({ id: `c-${c.id}-s`, date: c.startDate, lane: "contracts", title: `Contract start: ${name}`, tab: "budget" });
    add({ id: `c-${c.id}-c`, date: c.completionDate, lane: "contracts", title: `Contract completion: ${name}`, tab: "budget" });
  }
  for (const c of claims) {
    add({ id: `pc-${c.id}-s`, date: c.dateSubmitted, lane: "contracts", title: `Payment claim ${c.claimNumber} submitted`, tab: "budget" });
    add({ id: `pc-${c.id}-p`, date: c.datePaid, lane: "contracts", title: `Payment claim ${c.claimNumber} paid`, tab: "budget" });
  }
  for (const v of variations) {
    const label = `Variation ${v.reference ?? ""} ${v.title}`.replace(/\s+/g, " ").trim();
    add({ id: `v-${v.id}-r`, date: v.dateRaised, lane: "changes", title: `${label} raised`, tab: "budget" });
    if (v.dateDecided && v.status !== "PROPOSED") {
      add({ id: `v-${v.id}-d`, date: v.dateDecided, lane: "changes", title: `${label} ${v.status === "APPROVED" ? "approved" : "rejected"}`, tab: "budget" });
    }
  }
  for (const e of eots) {
    add({ id: `e-${e.id}-s`, date: e.dateSubmitted, lane: "changes", title: `EOT claim: ${e.title}`, detail: `${e.daysClaimed} days claimed`, tab: "schedule" });
    if (e.dateDecided && e.status !== "SUBMITTED") {
      add({ id: `e-${e.id}-d`, date: e.dateDecided, lane: "changes", title: `EOT ${e.status === "APPROVED" ? `approved (${e.daysGranted ?? e.daysClaimed} days)` : "rejected"}: ${e.title}`, tab: "schedule" });
    }
  }
  for (const d of delays) {
    add({ id: `d-${d.id}`, date: d.dateStarted, lane: "changes", title: `Delay: ${d.title}`, tab: "schedule" });
  }
  for (const a of amendments) {
    add({ id: `am-${a.id}`, date: a.effectiveDate, lane: "changes", title: `Amendment: ${a.title}`, detail: a.approvalRef, tab: "history", planned: false });
  }
  for (const v of visits) {
    add({ id: `sv-${v.id}`, date: v.visitDate, lane: "site", title: `Site visit: ${v.location}`, tab: "site" });
  }
  for (const m of meetings) {
    add({ id: `mm-${m.id}`, date: m.meetingDate, lane: "site", title: `Meeting: ${m.title}`, tab: "overview" });
  }
  for (const r of rfis) {
    add({ id: `r-${r.id}-r`, date: r.dateRaised, lane: "documents", title: `RFI ${r.rfiNumber} raised: ${r.subject}`, tab: "quality" });
    add({ id: `r-${r.id}-a`, date: r.dateAnswered, lane: "documents", title: `RFI ${r.rfiNumber} answered`, tab: "quality" });
  }
  for (const r of reports) {
    add({ id: `mr-${r.id}`, date: r.reportingMonth, lane: "documents", title: `Monthly report: ${r.reportingMonth.toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" })}`, tab: "monthly-reporting", planned: false });
  }
  for (const p of permits) {
    add({ id: `pe-${p.id}-a`, date: p.dateApproved, lane: "documents", title: `Permit approved: ${p.title}`, tab: "budget" });
    add({ id: `pe-${p.id}-x`, date: p.expiryDate, lane: "documents", title: `Permit expires: ${p.title}`, tab: "budget", planned: true });
  }
  for (const c of correspondence) {
    add({ id: `co-${c.id}`, date: c.dateSent, lane: "documents", title: `Correspondence: ${c.subject}`, tab: "quality" });
  }
  for (const t of tenders) {
    add({ id: `tp-${t.id}-i`, date: t.dateIssued, lane: "procurement", title: `Tender issued: ${t.title}`, tab: "procurement" });
    add({ id: `tp-${t.id}-c`, date: t.closingDate, lane: "procurement", title: `Tender closes: ${t.title}`, tab: "procurement" });
    add({ id: `tp-${t.id}-b`, date: t.siteBriefingDate, lane: "procurement", title: `Tender site briefing: ${t.title}`, tab: "procurement" });
    if (!t.dateAwarded && t.status !== "CANCELLED") {
      add({ id: `tp-${t.id}-t`, date: t.targetAwardDate, lane: "procurement", title: `Tender award due: ${t.title}`, tab: "procurement", planned: true });
    }
    add({ id: `tp-${t.id}-a`, date: t.dateAwarded, lane: "procurement", title: `Tender awarded: ${t.title}`, tab: "procurement" });
  }
  for (const a of activity) {
    // While procurement is locked, keep tender activity out of the feed too.
    if (!showProcurement && isProcurementActivity(a.action)) continue;
    add({ id: `a-${a.id}`, date: a.createdAt, lane: "activity", title: `${a.userName} ${a.action}`, planned: false });
  }

  return out.sort((a, b) => a.date.localeCompare(b.date));
}

// ---- Amendments -----------------------------------------------------------------

export const AMENDMENT_CATEGORIES = ["BUDGET", "CONTRACT", "SCHEDULE", "SCOPE", "PEOPLE", "STATUS", "OTHER"] as const;

// Recorded field changes that count as amendments, by entity and field.
const KEY_CHANGES: Record<string, Record<string, { category: string; label: string; money?: boolean; date?: boolean }>> = {
  project: {
    budget: { category: "BUDGET", label: "Original budget", money: true },
    latestApprovedBudget: { category: "BUDGET", label: "Approved budget", money: true },
    contingency: { category: "BUDGET", label: "Contingency", money: true },
    targetCompletionDate: { category: "SCHEDULE", label: "Approved completion target", date: true },
    projectManager: { category: "PEOPLE", label: "Project manager" },
    projectDirector: { category: "PEOPLE", label: "Project director" },
    projectSponsor: { category: "PEOPLE", label: "Project sponsor" },
    status: { category: "STATUS", label: "Project status" },
  },
  contract: {
    contractValue: { category: "CONTRACT", label: "Contract value", money: true },
    approvedBudget: { category: "CONTRACT", label: "Approved contract budget", money: true },
    contingency: { category: "CONTRACT", label: "Contract contingency", money: true },
    provisionalItemsValue: { category: "CONTRACT", label: "Provisional items", money: true },
    completionDate: { category: "SCHEDULE", label: "Contract completion date", date: true },
  },
};

export interface AmendmentRow {
  id: string;
  source: "manual" | "recorded" | "variation" | "eot";
  category: string;
  date: string;
  title: string;
  previousValue: string | null;
  newValue: string | null;
  reason: string | null;
  approvalRef: string | null;
  by: string;
  money?: boolean;
  isDate?: boolean;
}

export async function buildAmendments(projectId: string): Promise<AmendmentRow[]> {
  const [manual, changes, variations, eots] = await Promise.all([
    prisma.projectAmendment.findMany({ where: { projectId } }),
    prisma.fieldChange.findMany({
      where: { projectId, entityType: { in: Object.keys(KEY_CHANGES) } },
    }),
    prisma.variation.findMany({ where: { projectId, status: "APPROVED" } }),
    prisma.eotClaim.findMany({ where: { projectId, status: "APPROVED" } }),
  ]);
  const rows: AmendmentRow[] = [];
  for (const a of manual) {
    rows.push({
      id: a.id,
      source: "manual",
      category: a.category,
      date: a.effectiveDate.toISOString(),
      title: a.title,
      previousValue: a.previousValue,
      newValue: a.newValue,
      reason: a.reason,
      approvalRef: a.approvalRef,
      by: a.createdByName,
    });
  }
  for (const c of changes) {
    const key = KEY_CHANGES[c.entityType]?.[c.field];
    if (!key) continue;
    rows.push({
      id: c.id,
      source: "recorded",
      category: key.category,
      date: c.createdAt.toISOString(),
      title: c.entityType === "contract" ? `${key.label} (${c.entityLabel})` : key.label,
      previousValue: c.oldValue,
      newValue: c.newValue,
      reason: null,
      approvalRef: null,
      by: c.userName,
      money: key.money,
      isDate: key.date,
    });
  }
  for (const v of variations) {
    rows.push({
      id: v.id,
      source: "variation",
      category: "CONTRACT",
      date: (v.dateDecided ?? v.updatedAt).toISOString(),
      title: `Variation approved: ${[v.reference, v.title].filter(Boolean).join(" ")}`,
      previousValue: null,
      newValue: v.costImpact === null ? null : String(v.costImpact),
      reason: v.timeImpactDays ? `${v.timeImpactDays} days time impact` : null,
      approvalRef: (v as { approvalReference?: string | null }).approvalReference ?? null,
      by: v.raisedByName ?? "",
      money: true,
    });
  }
  for (const e of eots) {
    rows.push({
      id: e.id,
      source: "eot",
      category: "SCHEDULE",
      date: (e.dateDecided ?? e.updatedAt).toISOString(),
      title: `Extension of time approved: ${e.title}`,
      previousValue: null,
      newValue: `${e.daysGranted ?? e.daysClaimed} days`,
      reason: e.cause,
      approvalRef: e.reference,
      by: e.raisedByName,
    });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date));
}

function parseAmendment(body: Record<string, unknown>) {
  const text = (v: unknown, max = 2000) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
  const category = typeof body.category === "string" && (AMENDMENT_CATEGORIES as readonly string[]).includes(body.category)
    ? body.category
    : null;
  const date = typeof body.effectiveDate === "string" ? new Date(body.effectiveDate) : null;
  return {
    category,
    title: text(body.title, 300),
    previousValue: text(body.previousValue, 500),
    newValue: text(body.newValue, 500),
    reason: text(body.reason),
    approvalRef: text(body.approvalRef, 200),
    effectiveDate: date && !Number.isNaN(date.getTime()) ? date : null,
  };
}

export const projectHistoryRouter = Router({ mergeParams: true });

projectHistoryRouter.get("/timeline", async (req: Request<Params>, res: Response) => {
  res.json(await buildTimeline(req, req.params.id));
});

projectHistoryRouter.get("/amendments", async (req: Request<Params>, res: Response) => {
  res.json(await buildAmendments(req.params.id));
});

projectHistoryRouter.post("/amendments", async (req: Request<Params>, res: Response) => {
  const project = await prisma.project.findUnique({ where: { id: req.params.id } });
  if (!project) return res.status(404).json({ error: "Project not found" });
  const a = parseAmendment(req.body as Record<string, unknown>);
  if (!a.title) return res.status(400).json({ error: "Give the amendment a title" });
  if (!a.category) return res.status(400).json({ error: "Pick a category" });
  if (!a.effectiveDate) return res.status(400).json({ error: "A valid date is required" });
  const amendment = await prisma.projectAmendment.create({
    data: {
      ...a,
      category: a.category,
      title: a.title,
      effectiveDate: a.effectiveDate,
      projectId: project.id,
      createdById: req.user!.sub,
      createdByName: req.user!.name,
    },
  });
  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `recorded the amendment "${amendment.title}"`,
  });
  res.status(201).json(amendment);
});

// /api/amendments/:id
export const amendmentsRouter = Router();

amendmentsRouter.put("/:id", async (req, res) => {
  const before = await prisma.projectAmendment.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!before) return res.status(404).json({ error: "Amendment not found" });
  const a = parseAmendment({ ...before, effectiveDate: before.effectiveDate.toISOString(), ...(req.body as object) });
  if (!a.title || !a.category || !a.effectiveDate) {
    return res.status(400).json({ error: "Title, category and date are required" });
  }
  const amendment = await prisma.projectAmendment.update({
    where: { id: before.id },
    data: { ...a, category: a.category, title: a.title, effectiveDate: a.effectiveDate },
  });
  await logActivity({
    projectId: before.project.id,
    projectName: before.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `updated the amendment "${amendment.title}"`,
  });
  res.json(amendment);
});

amendmentsRouter.delete("/:id", async (req, res) => {
  const before = await prisma.projectAmendment.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!before) return res.status(404).json({ error: "Amendment not found" });
  await recycle("projectAmendment", before.id, req.user!);
  await logActivity({
    projectId: before.project.id,
    projectName: before.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `deleted the amendment "${before.title}"`,
  });
  res.status(204).send();
});
