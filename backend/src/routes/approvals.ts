import { Router } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../prisma";
import { logActivity } from "../activityLog";
import { approvalLimits, limitsAreOn, money, overLimit } from "../approvalLimits";
import { canAccessSection, lockedResponse } from "../sectionLocks";
import { awardToApprove, hideLockedAwards } from "../tenderApproval";
import { TENDER_AWARD } from "../tenderFields";

// Approvals (3.0): a variation, payment claim or tender award (5.14, see
// tenderApproval.ts) is sent to a named person,
// who approves or rejects it with a comment. Every request and decision is
// kept, so the delegation trail is on record. Approving a variation also
// sets its status to Approved (and rejecting, to Rejected); a payment claim's
// own status is left for the project team to set when it's certified.
// Variations also follow the approval limits, when set (approvalLimits.ts).

const router = Router();
const ENTITY_TYPES = ["variation", "paymentClaim", TENDER_AWARD] as const;

interface Entity {
  projectId: string;
  label: string;
  amount: unknown;
  subjectId?: string | null;
  quiet?: string; // how the activity feed names it, if not by its label
  problem?: string; // why it can't be approved as it stands
}

async function loadEntity(entityType: string, entityId: string): Promise<Entity | null> {
  if (entityType === TENDER_AWARD) return awardToApprove(entityId);
  if (entityType === "variation") {
    const v = await prisma.variation.findUnique({ where: { id: entityId } });
    return v && { projectId: v.projectId, label: `Variation ${v.reference ?? ""} ${v.title}`.replace(/\s+/g, " ").trim(), amount: v.costImpact };
  }
  if (entityType === "paymentClaim") {
    const c = await prisma.paymentClaim.findUnique({ where: { id: entityId } });
    return c && { projectId: c.projectId, label: `Payment claim ${c.claimNumber}`, amount: c.claimedAmount };
  }
  return null;
}

// GET /api/approvals?mine=pending | ?projectId= | ?entityType=&entityId=
router.get("/", async (req, res) => {
  const { mine, projectId, entityType, entityId } = req.query as Record<string, string | undefined>;
  const where: Record<string, unknown> = {};
  if (mine === "pending") {
    where.approverId = req.user!.sub;
    where.status = "PENDING";
  } else if (mine === "requested") {
    where.requestedById = req.user!.sub;
  }
  if (projectId) where.projectId = projectId;
  if (entityType && entityId) {
    where.entityType = entityType;
    where.entityId = entityId;
  }
  const rows = await prisma.approvalRequest.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: 200,
    include: { project: { select: { id: true, name: true } } },
  });
  res.json(await hideLockedAwards(req, rows));
});

// Who can approve variations, and up to what value.
router.get("/limits", async (_req, res) => {
  res.json({ on: await limitsAreOn(), people: await approvalLimits() });
});

router.post("/", async (req, res) => {
  const { entityType, entityId, approverId, note } = req.body as Record<string, unknown>;
  if (typeof entityType !== "string" || !(ENTITY_TYPES as readonly string[]).includes(entityType)) {
    return res.status(400).json({ error: "Approvals are for variations, payment claims and tender awards" });
  }
  if (typeof entityId !== "string" || typeof approverId !== "string") {
    return res.status(400).json({ error: "Choose what to approve and who approves it" });
  }
  const [entity, approver] = await Promise.all([
    loadEntity(entityType, entityId),
    prisma.user.findUnique({ where: { id: approverId }, select: { id: true, name: true, active: true, role: true } }),
  ]);
  if (!entity) return res.status(404).json({ error: "Record not found" });
  if (entityType === TENDER_AWARD) {
    if (!(await canAccessSection(req, entity.projectId, "procurement"))) return lockedResponse(res);
    if (entity.problem) return res.status(400).json({ error: entity.problem });
    if (approverId === req.user!.sub) return res.status(400).json({ error: "Someone else needs to approve the award" });
  }
  if (!approver || !approver.active || approver.role === "VIEWER") {
    return res.status(400).json({ error: "Choose an active user who can approve" });
  }
  const over = entityType === "variation" ? await overLimit(approver.id, entity.amount) : null;
  if (over) return res.status(400).json({ error: over });
  const open = await prisma.approvalRequest.findFirst({ where: { entityType, entityId, status: "PENDING" } });
  if (open) return res.status(409).json({ error: `Already waiting on ${open.approverName}` });

  const request = await prisma.approvalRequest.create({
    data: {
      projectId: entity.projectId,
      entityType,
      entityId,
      entityLabel: entity.label,
      amount: entity.amount as Prisma.Decimal | null,
      subjectId: entity.subjectId ?? null,
      requestedById: req.user!.sub,
      requestedByName: req.user!.name,
      approverId: approver.id,
      approverName: approver.name,
      note: typeof note === "string" && note.trim() ? note.trim().slice(0, 2000) : null,
    },
    include: { project: { select: { id: true, name: true } } },
  });
  await logActivity({
    projectId: entity.projectId,
    projectName: request.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `requested approval of ${entity.quiet ?? entity.label} from ${approver.name}`,
  });
  res.status(201).json(request);
});

// POST /api/approvals/:id/decide { decision: "APPROVED" | "REJECTED", comment }
router.post("/:id/decide", async (req, res) => {
  const { decision, comment } = req.body as Record<string, unknown>;
  if (decision !== "APPROVED" && decision !== "REJECTED") {
    return res.status(400).json({ error: "Approve or reject" });
  }
  const request = await prisma.approvalRequest.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!request) return res.status(404).json({ error: "Approval not found" });
  if (request.status !== "PENDING") return res.status(409).json({ error: "This has already been decided" });
  if (request.approverId !== req.user!.sub && req.user!.role !== "ADMIN") {
    return res.status(403).json({ error: `Only ${request.approverName} (or an admin) can decide this` });
  }
  const award = request.entityType === TENDER_AWARD;
  if (award) {
    if (!(await canAccessSection(req, request.projectId, "procurement"))) return lockedResponse(res);
    if (request.requestedById === req.user!.sub) return res.status(403).json({ error: "Someone else needs to decide an award you asked for" });
  }
  const text = typeof comment === "string" && comment.trim() ? comment.trim().slice(0, 2000) : null;
  if (decision === "REJECTED" && !text) {
    return res.status(400).json({ error: "Say why it's rejected" });
  }
  const now = await loadEntity(request.entityType, request.entityId);
  if (decision === "APPROVED" && award && (!now || now.problem)) {
    return res.status(409).json({ error: `This can't be approved as it stands: ${(now?.problem ?? "the tender has been deleted").replace(/^./, (c) => c.toLowerCase())}.` });
  }
  if (decision === "APPROVED" && now) {
    if (award && now.subjectId !== request.subjectId) {
      await prisma.approvalRequest.update({
        where: { id: request.id },
        data: { amount: now.amount as Prisma.Decimal | null, entityLabel: now.label, subjectId: now.subjectId },
      });
      return res.status(409).json({ error: "A different tenderer is recommended now. Check it, then decide." });
    }
    // Approve what they've seen, not a value changed since it was sent.
    if (Number(now.amount) !== Number(request.amount)) {
      await prisma.approvalRequest.update({ where: { id: request.id }, data: { amount: now.amount as Prisma.Decimal | null } });
      return res.status(409).json({ error: `The value has changed from ${money(request.amount)} to ${money(now.amount)} since this was sent. Check it, then decide.` });
    }
    const over = request.entityType === "variation" ? await overLimit(req.user!.sub, now.amount) : null;
    if (over) return res.status(403).json({ error: over });
  }
  const decided = await prisma.approvalRequest.update({
    where: { id: request.id },
    data: { status: decision, decisionComment: text, decidedAt: new Date() },
    include: { project: { select: { id: true, name: true } } },
  });
  if (request.entityType === "variation") {
    await prisma.variation
      .update({ where: { id: request.entityId }, data: { status: decision, dateDecided: new Date() } })
      .catch(() => undefined);
  }
  const by = request.approverId === req.user!.sub ? "" : ` on behalf of ${request.approverName}`;
  await logActivity({
    projectId: request.projectId,
    projectName: request.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `${decision === "APPROVED" ? "approved" : "rejected"} ${award ? (now?.quiet ?? "a tender award") + by : `${request.entityLabel}${by}${text ? `: "${text}"` : ""}`}`,
  });
  res.json(decided);
});

router.post("/:id/cancel", async (req, res) => {
  const request = await prisma.approvalRequest.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!request) return res.status(404).json({ error: "Approval not found" });
  if (request.status !== "PENDING") return res.status(409).json({ error: "This has already been decided" });
  if (request.requestedById !== req.user!.sub && req.user!.role !== "ADMIN") {
    return res.status(403).json({ error: "Only the person who asked (or an admin) can withdraw it" });
  }
  const cancelled = await prisma.approvalRequest.update({
    where: { id: request.id },
    data: { status: "CANCELLED", decidedAt: new Date() },
  });
  await logActivity({
    projectId: request.projectId,
    projectName: request.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `withdrew the approval request for ${request.entityType === TENDER_AWARD ? "a tender award" : request.entityLabel}`,
  });
  res.json((await hideLockedAwards(req, [cancelled]))[0]);
});

export default router;
