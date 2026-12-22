import { recycle } from "../recycleBin";
import { Router, Request } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { logActivity } from "../activityLog";
import { GATEWAYS, HANDOVER_QUESTIONS, OPTIONS, SIZING_FACTORS, sizeProject } from "../governance/meta";
import { PHASES, TRACKER_DOCS } from "../governance/documents";
import { AUDIT_GROUPS } from "../governance/audit";
import { loadPortfolioGovernance, loadProjectGovernance } from "../governance/service";

// Gateway Checklists and the Auditing Checklist (3.2). Mounted at
// /api/governance behind readOnlyGuarded, so Viewers can look but not edit.
const router = Router();

const text = (v: unknown, max = 5000) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const date = (v: unknown) => {
  if (!v || typeof v !== "string") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d;
};
const oneOf = (v: unknown, values: string[]) => (typeof v === "string" && values.includes(v) ? v : null);
const optionValues = (list: { value: string }[]) => list.map((o) => o.value);

async function projectOr404(id: string) {
  return prisma.project.findUnique({ where: { id }, select: { id: true, name: true } });
}

async function log(req: Request, project: { id: string; name: string }, action: string) {
  await logActivity({ projectId: project.id, projectName: project.name, userId: req.user!.sub, userName: req.user!.name, action });
}

router.get("/meta", (_req, res) => {
  res.json({ sizingFactors: SIZING_FACTORS, gateways: GATEWAYS, handoverQuestions: HANDOVER_QUESTIONS, options: OPTIONS, phases: PHASES, documents: TRACKER_DOCS, auditGroups: AUDIT_GROUPS });
});

router.get("/portfolio", async (_req, res) => {
  res.json(await loadPortfolioGovernance());
});

router.get("/projects/:id", async (req, res) => {
  const loaded = await loadProjectGovernance(req.params.id);
  if (!loaded) return res.status(404).json({ error: "Project not found" });
  const p = loaded.project;
  const [benefits, qualityRequirements, landIssues] = await Promise.all([
    prisma.benefit.findMany({ where: { projectId: p.id }, orderBy: { createdAt: "asc" } }),
    prisma.qualityRequirement.findMany({ where: { projectId: p.id }, orderBy: { createdAt: "asc" } }),
    prisma.landIssue.findMany({ where: { projectId: p.id }, orderBy: { createdAt: "asc" } }),
  ]);
  res.json({
    projectId: p.id,
    sizing: p.sizing,
    assessments: p.gatewayAssessments,
    summary: loaded.gateways,
    audit: { checks: loaded.checks, score: loaded.score },
    benefits,
    qualityRequirements,
    landIssues,
  });
});

// ---- Project Sizing Tool
router.put("/projects/:id/sizing", async (req, res) => {
  const project = await projectOr404(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  const b = req.body as Record<string, unknown>;
  const ratings: Record<string, string> = {};
  const comments: Record<string, string> = {};
  const rawRatings = (b.ratings ?? {}) as Record<string, unknown>;
  const rawComments = (b.comments ?? {}) as Record<string, unknown>;
  for (const f of SIZING_FACTORS) {
    const r = oneOf(rawRatings[f.key], ["LOW", "MODERATE", "HIGH"]);
    if (r) ratings[f.key] = r;
    const c = text(rawComments[f.key], 1000);
    if (c) comments[f.key] = c;
  }
  const sized = sizeProject(ratings);
  const adjusted = oneOf(b.adjustedCategory, ["MODERATE", "MAJOR"]);
  if (adjusted && !text(b.adjustmentReason)) {
    return res.status(400).json({ error: "Give the reason for escalating the category" });
  }
  const data = {
    pathway: oneOf(b.pathway, ["STANDARD", "DTF", "EMERGENT"]) ?? "STANDARD",
    businessArea: text(b.businessArea, 200),
    proposalAuthor: text(b.proposalAuthor, 200),
    dateAssessed: date(b.dateAssessed),
    assessmentStage: text(b.assessmentStage, 200),
    ratings,
    comments,
    score: sized.rated ? sized.score : null,
    calculatedCategory: sized.calculated,
    adjustedCategory: adjusted,
    adjustmentReason: adjusted ? text(b.adjustmentReason) : null,
    adjustmentApprovedBy: adjusted ? text(b.adjustmentApprovedBy, 200) : null,
    adjustmentDate: adjusted ? date(b.adjustmentDate) : null,
    updatedByName: req.user!.name,
  };
  const before = await prisma.projectSizing.findUnique({ where: { projectId: project.id } });
  const sizing = await prisma.projectSizing.upsert({ where: { projectId: project.id }, create: { projectId: project.id, ...data }, update: data });
  const cat = adjusted ?? sized.calculated;
  if (!before || before.calculatedCategory !== sizing.calculatedCategory || before.adjustedCategory !== sizing.adjustedCategory || before.pathway !== sizing.pathway) {
    await log(req, project, data.pathway !== "STANDARD"
      ? `set the gateway pathway to ${data.pathway === "DTF" ? "DTF-referred" : "emergent works"}`
      : cat ? `sized the project as ${cat.toLowerCase()} (score ${sized.score})` : `updated the project sizing (${sized.rated} of 13 factors rated)`);
  }
  res.json(sizing);
});

// ---- Gateway Maturity Assessment & Endorsement
function cleanMap(v: unknown, keys: string[], fields: Record<string, string[] | "text" | "date">) {
  const out: Record<string, Record<string, string>> = {};
  const raw = (v ?? {}) as Record<string, Record<string, unknown>>;
  for (const k of keys) {
    const row = raw[k];
    if (!row || typeof row !== "object") continue;
    const clean: Record<string, string> = {};
    for (const [f, kind] of Object.entries(fields)) {
      const value = kind === "text" ? text(row[f], 2000) : kind === "date" ? (date(row[f])?.toISOString().slice(0, 10) ?? null) : oneOf(row[f], kind);
      if (value) clean[f] = value;
    }
    if (Object.keys(clean).length) out[k] = clean;
  }
  return out;
}

router.put("/projects/:id/gateways/:gateway", async (req, res) => {
  const project = await projectOr404(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  const def = GATEWAYS.find((g) => g.gateway === Number(req.params.gateway));
  if (!def) return res.status(404).json({ error: "Unknown gateway" });
  const b = req.body as Record<string, unknown>;
  const data = {
    handover: oneOf(b.handover, optionValues(OPTIONS.handover)),
    assessmentDate: date(b.assessmentDate),
    preparedBy: text(b.preparedBy, 200),
    answers: cleanMap(b.answers, def.questions.map((q) => q.key), { confidence: optionValues(OPTIONS.confidence), comments: "text" }),
    endorsements: cleanMap(b.endorsements, def.roles.map((r) => r.key), { name: "text", decision: optionValues(OPTIONS.endorse), comments: "text", date: "date" }),
    handoverAnswers: cleanMap(b.handoverAnswers, HANDOVER_QUESTIONS.map((q) => q.key), { answer: optionValues(OPTIONS.endorse), comments: "text" }),
    receivingLead: text(b.receivingLead, 200),
    handoverAcceptedDate: date(b.handoverAcceptedDate),
    recommendation: oneOf(b.recommendation, optionValues(OPTIONS.recommendation)),
    conditions: text(b.conditions),
    pscChair: text(b.pscChair, 200),
    pscDecision: oneOf(b.pscDecision, optionValues(OPTIONS.decision)),
    pscDate: date(b.pscDate),
    delegateName: text(b.delegateName, 200),
    delegateDecision: oneOf(b.delegateDecision, optionValues(OPTIONS.decision)),
    delegateDate: date(b.delegateDate),
    updatedByName: req.user!.name,
  };
  const key = { projectId_gateway: { projectId: project.id, gateway: def.gateway } };
  const before = await prisma.gatewayAssessment.findUnique({ where: key });
  const saved = await prisma.gatewayAssessment.upsert({ where: key, create: { projectId: project.id, gateway: def.gateway, ...data }, update: data });
  if (!before) await log(req, project, `started the Gateway ${def.gateway} maturity assessment`);
  if (data.recommendation && before?.recommendation !== data.recommendation) {
    await log(req, project, `recorded the Gateway ${def.gateway} recommendation: ${OPTIONS.recommendation.find((o) => o.value === data.recommendation)!.label.toLowerCase()}`);
  }
  if (data.pscDecision && before?.pscDecision !== data.pscDecision) {
    await log(req, project, `recorded the PSC decision for Gateway ${def.gateway}: ${OPTIONS.decision.find((o) => o.value === data.pscDecision)!.label.toLowerCase()}`);
  }
  res.json(saved);
});

// ---- Phase Document Tracker
router.put("/projects/:id/documents/:docKey", async (req, res) => {
  const project = await projectOr404(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  const doc = TRACKER_DOCS.find((d) => d.key === req.params.docKey);
  if (!doc) return res.status(404).json({ error: "Unknown document" });
  const b = req.body as Record<string, unknown>;
  const data = {
    status: oneOf(b.status, optionValues(OPTIONS.docStatus)) ?? "NOT_STARTED",
    link: text(b.link, 1000),
    reviewedBy: text(b.reviewedBy, 200),
    reviewDate: date(b.reviewDate),
    notes: text(b.notes, 2000),
    updatedByName: req.user!.name,
  };
  const key = { projectId_docKey: { projectId: project.id, docKey: doc.key } };
  const before = await prisma.gatewayDocument.findUnique({ where: key });
  const saved = await prisma.gatewayDocument.upsert({ where: key, create: { projectId: project.id, docKey: doc.key, ...data }, update: data });
  if (before?.status !== saved.status) {
    const label = OPTIONS.docStatus.find((o) => o.value === saved.status)!.label.toLowerCase();
    await log(req, project, `marked "${doc.label.replace(/ \(.*$/, "")}" ${label} in the document tracker`);
  }
  res.json(saved);
});

// ---- Audit checks: a person's call where the data can't tell
router.put("/projects/:id/audit-checks/:checkKey", async (req, res) => {
  const project = await projectOr404(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  const checkKey = String(req.params.checkKey).slice(0, 100);
  const status = oneOf((req.body as Record<string, unknown>).status, ["DONE", "NOT_APPLICABLE"]);
  const note = text((req.body as Record<string, unknown>).note, 1000);
  const key = { projectId_checkKey: { projectId: project.id, checkKey } };
  if (!status) {
    await prisma.auditCheck.deleteMany({ where: { projectId: project.id, checkKey } });
    return res.status(204).send();
  }
  if (!note) return res.status(400).json({ error: "Add a short note saying why" });
  const saved = await prisma.auditCheck.upsert({
    where: key,
    create: { projectId: project.id, checkKey, status, note, updatedByName: req.user!.name },
    update: { status, note, updatedByName: req.user!.name },
  });
  await log(req, project, `marked audit check "${checkKey}" ${status === "DONE" ? "done" : "not applicable"}`);
  res.json(saved);
});

// ---- Simple registers: benefits, quality plan, land dealings
type FieldKind = "text" | "date" | { oneOf: string[] };
interface RegisterDef {
  path: string;
  model: "benefit" | "qualityRequirement" | "landIssue";
  noun: string;
  titleField: string;
  required: string[];
  fields: Record<string, FieldKind>;
}

const REGISTERS: RegisterDef[] = [
  {
    path: "benefits", model: "benefit", noun: "benefit", titleField: "description", required: ["description"],
    fields: { reference: "text", originalProblem: "text", description: "text", metrics: "text", timeframe: "text", ownerName: "text", status: { oneOf: optionValues(OPTIONS.benefitStatus) }, comments: "text" },
  },
  {
    path: "quality", model: "qualityRequirement", noun: "quality plan item", titleField: "deliverable", required: ["deliverable"],
    fields: { reference: "text", deliverable: "text", requirementType: "text", consequence: "text", acceptanceCriteria: "text", evidenceRequired: "text", status: { oneOf: optionValues(OPTIONS.qualityStatus) }, ownerName: "text", reviewer: "text", comments: "text" },
  },
  {
    path: "land", model: "landIssue", noun: "land issue", titleField: "landowner", required: ["landowner", "description"],
    fields: { landowner: "text", propertyAddress: "text", description: "text", status: { oneOf: optionValues(OPTIONS.landStatus) }, dateIdentified: "date", targetResolutionDate: "date", comments: "text" },
  },
];

function registerData(def: RegisterDef, body: Record<string, unknown>, partial: boolean) {
  const data: Record<string, unknown> = {};
  for (const [field, kind] of Object.entries(def.fields)) {
    if (partial && body[field] === undefined) continue;
    const v = body[field];
    data[field] = kind === "text" ? text(v) : kind === "date" ? date(v) : oneOf(v, kind.oneOf) ?? undefined;
    if (data[field] === undefined) delete data[field];
  }
  return data;
}

// Prisma delegates share these calls; typed loosely to keep one handler.
type Delegate = {
  create(a: unknown): Promise<Record<string, unknown>>;
  update(a: unknown): Promise<Record<string, unknown>>;
  delete(a: unknown): Promise<unknown>;
  findUnique(a: unknown): Promise<(Record<string, unknown> & { projectId: string }) | null>;
};
const delegate = (model: RegisterDef["model"]) => prisma[model] as unknown as Delegate;

for (const def of REGISTERS) {
  router.post(`/projects/:id/${def.path}`, async (req, res) => {
    const project = await projectOr404(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found" });
    const data = registerData(def, req.body as Record<string, unknown>, false);
    const gap = def.required.find((f) => !data[f]);
    if (gap) return res.status(400).json({ error: `Fill in the ${gap.replace(/([A-Z])/g, " $1").toLowerCase()}` });
    const saved = await delegate(def.model).create({ data: { ...data, projectId: project.id, createdByName: req.user!.name } });
    await log(req, project, `added ${def.noun} "${String(saved[def.titleField]).slice(0, 80)}"`);
    res.status(201).json(saved);
  });
  router.put(`/${def.path}/:itemId`, async (req, res) => {
    const existing = await delegate(def.model).findUnique({ where: { id: req.params.itemId } });
    if (!existing) return res.status(404).json({ error: "Not found" });
    const data = registerData(def, req.body as Record<string, unknown>, true);
    const gap = def.required.find((f) => f in data && !data[f]);
    if (gap) return res.status(400).json({ error: `Fill in the ${gap.replace(/([A-Z])/g, " $1").toLowerCase()}` });
    try {
      res.json(await delegate(def.model).update({ where: { id: existing.id }, data }));
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError) return res.status(400).json({ error: "Couldn't save" });
      throw err;
    }
  });
  router.delete(`/${def.path}/:itemId`, async (req, res) => {
    const existing = await delegate(def.model).findUnique({ where: { id: req.params.itemId } });
    if (!existing) return res.status(404).json({ error: "Not found" });
    const project = await projectOr404(existing.projectId);
    await recycle(def.model, String(existing.id), req.user!);
    if (project) await log(req, project, `removed ${def.noun} "${String(existing[def.titleField]).slice(0, 80)}"`);
    res.status(204).send();
  });
}

export default router;
