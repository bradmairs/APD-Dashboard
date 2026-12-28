import { Request, Response, Router } from "express";
import { prisma } from "../prisma";
import { canAccessSection, lockedResponse } from "../sectionLocks";
import { logActivity } from "../activityLog";
import { criteriaOf, membersToScore, mergeScores, panelOf } from "../tenderFields";

// Each panel member's own scores, given before the panel agrees the final
// ones (TenderSubmission.scores). Someone on the panel doesn't see the others'
// until they've finished their own.

// GET /api/projects/:id/panel-scores — one row per package with a panel.
export const projectPanelScoresRouter = Router({ mergeParams: true });
projectPanelScoresRouter.get("/", async (req: Request<{ id: string }>, res: Response) => {
  const packages = await prisma.tenderPackage.findMany({
    where: { projectId: req.params.id },
    select: { id: true, status: true, criteria: true, panel: true, submissions: { select: { id: true, stage: true, conforming: true, panelScores: true } } },
  });
  const me = req.user!.sub;
  res.json(
    packages
      .filter((p) => panelOf(p.panel).length)
      .map((p) => {
        const panel = panelOf(p.panel);
        const rows = p.submissions.flatMap((s) => s.panelScores).filter((r) => panel.some((m) => m.id === r.memberId));
        const toScore = membersToScore(p, p.submissions, rows);
        const mine = panel.filter((m) => m.userId === me).map((m) => m.id);
        const hidden = p.status !== "AWARDED" && mine.some((id) => toScore.includes(id));
        return {
          tenderPackageId: p.id,
          toScore,
          hidden,
          scores: rows
            .filter((r) => !hidden || mine.includes(r.memberId) || r.enteredById === me)
            .map((r) => ({ tenderSubmissionId: r.tenderSubmissionId, memberId: r.memberId, scores: r.scores })),
        };
      })
  );
});

// PUT /api/tender-packages/:id/panel-scores
// { memberId, scores: { [submissionId]: { [criterionId]: 0–10 | null } } }
export const packagePanelScoresRouter = Router({ mergeParams: true });
packagePanelScoresRouter.put("/", async (req: Request<{ id: string }>, res: Response) => {
  const pkg = await prisma.tenderPackage.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } }, submissions: { select: { id: true, stage: true } } },
  });
  if (!pkg) return res.status(404).json({ error: "Tender package not found" });
  if (!(await canAccessSection(req, pkg.projectId, "procurement"))) return lockedResponse(res);
  if (pkg.status === "AWARDED" || pkg.status === "CANCELLED") return res.status(409).json({ error: "This tender is finished, so its scores can't change" });

  const { memberId, scores } = (req.body ?? {}) as { memberId?: unknown; scores?: unknown };
  const member = panelOf(pkg.panel).find((m) => m.id === memberId);
  if (!member || !member.scoring) return res.status(400).json({ error: "Choose someone on the panel who scores the tenders" });
  if (member.userId && member.userId !== req.user!.sub && req.user!.role !== "ADMIN") {
    return res.status(403).json({ error: `Only ${member.name} (or an admin) can enter their scores` });
  }
  if (!scores || typeof scores !== "object" || Array.isArray(scores)) return res.status(400).json({ error: "Scores must be given by tender" });
  const byHand = criteriaOf(pkg.criteria).filter((c) => !c.fromPrice).map((c) => c.id);
  const changes = Object.entries(scores as Record<string, unknown>);
  for (const [submissionId, change] of changes) {
    if (!pkg.submissions.some((s) => s.id === submissionId && s.stage === "SUBMITTED")) return res.status(400).json({ error: "That tenderer hasn't put in a tender" });
    const checked = mergeScores({}, change);
    if (typeof checked === "string") return res.status(400).json({ error: checked });
    if (Object.keys(change as object).some((id) => !byHand.includes(id))) return res.status(400).json({ error: "The criteria have changed. Reload the page and score again" });
  }

  await prisma.$transaction(async (db) => {
    // One at a time per tender, so scores saved together are all kept.
    await db.$queryRaw`SELECT id FROM "TenderPackage" WHERE id = ${pkg.id} FOR UPDATE`;
    for (const [tenderSubmissionId, change] of changes) {
      const key = { tenderSubmissionId_memberId: { tenderSubmissionId, memberId: member.id } };
      const before = await db.tenderPanelScore.findUnique({ where: key });
      const next = mergeScores(before?.scores, change) as Record<string, number>;
      const by = { scores: next, enteredById: req.user!.sub, enteredByName: req.user!.name };
      await db.tenderPanelScore.upsert({ where: key, create: { tenderSubmissionId, memberId: member.id, ...by }, update: by });
    }
  });
  if (changes.length) {
    const theirs = member.userId === req.user!.sub ? "their own" : `${member.name}'s`;
    await logActivity({
      projectId: pkg.project.id,
      projectName: pkg.project.name,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: `entered ${theirs} panel scores for tender package "${pkg.title}"`,
    });
  }
  res.status(204).send();
});
