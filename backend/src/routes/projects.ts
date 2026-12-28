import { sentBefore } from "../clientId";
import { recycle } from "../recycleBin";
import { recordChanges } from "../fieldHistory";
import fs from "fs";
import path from "path";
import { describeError } from "../errors";
import { PROJECT_FIELDS, ProjectData, hasText, pickFields } from "../requestBody";
import { ActionImportPreview, previewMinutesActions } from "../minutesActionImport";
import { StillReading, startReading, waitForReading } from "../minutesFiles";
import { findSetup } from "../projectSetup";
import { canReadMinutes } from "../minutesReader";
import { Router } from "express";
import { prisma } from "../prisma";
import sectionLocksRouter from "./sectionLocks";
import { projectHistoryRouter } from "./projectHistory";
import { canAccessSection, guardProjectSection, isProcurementActivity } from "../sectionLocks";
import projectTasksRouter from "./tasks";
import projectReportsRouter from "./monthlyReports";
import projectMilestonesRouter from "./milestones";
import projectCashFlowRouter from "./cashFlow";
import projectSiteVisitsRouter from "./siteVisits";
import { projectSitePhotosRouter } from "./siteVisitPhotos";
import projectVariationsRouter from "./variations";
import projectRisksRouter from "./risks";
import projectActionItemsRouter from "./actionItems";
import projectStakeholdersRouter from "./stakeholders";
import projectPermitsRouter from "./permits";
import projectLessonsLearnedRouter from "./lessonsLearned";
import projectSqeRouter from "./sqe";
import projectEotClaimsRouter from "./eotClaims";
import projectDelaysRouter from "./delays";
import projectChecklistItemsRouter from "./checklistItems";
import projectDefectsRouter from "./defects";
import projectPaymentClaimsRouter from "./paymentClaims";
import projectInsuranceWarrantiesRouter from "./insuranceWarranties";
import projectRfisRouter from "./rfis";
import projectDocumentsRouter from "./documents";
import projectCommunityEnquiriesRouter from "./communityEnquiries";
import projectSubcontractorsRouter from "./subcontractors";
import projectContractsRouter from "./contracts";
import projectMeetingMinutesRouter from "./meetingMinutes";
import projectCorrespondenceRouter from "./correspondence";
import projectTrainingRecordsRouter from "./trainingRecords";
import projectPerformanceReviewsRouter from "./performanceReviews";
import projectToolboxTalksRouter from "./toolboxTalks";
import projectEnvironmentalMonitoringRouter from "./environmentalMonitoring";
import projectSafetyInspectionsRouter from "./safetyInspections";
import projectTenderPackagesRouter from "./tenderPackages";
import { projectTenderSubmissionsRouter } from "./tenderSubmissions";
import { projectTenderLogRouter } from "./tenderLog";
import { projectPanelScoresRouter } from "./panelScores";
import projectArchiveLinksRouter from "./archiveLinks";
import { describeProjectChanges, logActivity } from "../activityLog";
import { upload } from "../upload";
import { canModifyProject } from "../permissions";

const router = Router();

// The project manager is picked from the user list (projectManagerId) rather
// than typed, so notifications can reliably tell whose project it is. The
// stored projectManager name is always derived from that user here, never
// taken from the client, so the two can't drift apart. Only touches the body
// when projectManagerId was actually sent, so older clients and CSV-style
// updates that only send other fields leave the manager alone.
async function resolveProjectManager(
  data: Record<string, unknown>
): Promise<string | null> {
  if (!("projectManagerId" in data)) {
    delete data.projectManager;
    return null;
  }
  const id = data.projectManagerId;
  if (id === null || id === "") {
    data.projectManagerId = null;
    data.projectManager = null;
    return null;
  }
  if (typeof id !== "string") return "Invalid project manager";
  const manager = await prisma.user.findUnique({
    where: { id },
    select: { name: true, active: true },
  });
  if (!manager || !manager.active) return "Project manager must be an active user";
  data.projectManager = manager.name;
  return null;
}

router.use("/:projectId/tasks", projectTasksRouter);
router.use("/:id/reports", projectReportsRouter);
router.use("/:id/milestones", projectMilestonesRouter);
router.use("/:id/cashflow", projectCashFlowRouter);
router.use("/:id/site-visits", projectSiteVisitsRouter);
router.use("/:id/site-visit-photos", projectSitePhotosRouter);
router.use("/:id/variations", projectVariationsRouter);
router.use("/:id/risks", projectRisksRouter);
router.use("/:id/action-items", projectActionItemsRouter);
router.use("/:id/stakeholders", projectStakeholdersRouter);
router.use("/:id/permits", projectPermitsRouter);
router.use("/:id/lessons-learned", projectLessonsLearnedRouter);
router.use("/:id/sqe", projectSqeRouter);
router.use("/:id/eot-claims", projectEotClaimsRouter);
router.use("/:id/delays", projectDelaysRouter);
router.use("/:id/checklist-items", projectChecklistItemsRouter);
router.use("/:id/defects", projectDefectsRouter);
router.use("/:id/payment-claims", projectPaymentClaimsRouter);
router.use("/:id/insurance-warranties", projectInsuranceWarrantiesRouter);
router.use("/:id/rfis", projectRfisRouter);
router.use("/:id/documents", projectDocumentsRouter);
router.use("/:id/community-enquiries", projectCommunityEnquiriesRouter);
router.use("/:id/subcontractors", projectSubcontractorsRouter);
router.use("/:id/contracts", projectContractsRouter);
router.use("/:id/meeting-minutes", projectMeetingMinutesRouter);
router.use("/:id/correspondence", projectCorrespondenceRouter);
router.use("/:id/training-records", projectTrainingRecordsRouter);
router.use("/:id/performance-reviews", projectPerformanceReviewsRouter);
router.use("/:id/toolbox-talks", projectToolboxTalksRouter);
router.use("/:id/environmental-monitoring", projectEnvironmentalMonitoringRouter);
router.use("/:id/safety-inspections", projectSafetyInspectionsRouter);
router.use("/:id/locks", sectionLocksRouter);
router.use("/:id/history", projectHistoryRouter);
// Procurement data is hidden while the project's procurement lock is on.
router.use("/:id/tender-packages", guardProjectSection("procurement"), projectTenderPackagesRouter);
router.use("/:id/tender-submissions", guardProjectSection("procurement"), projectTenderSubmissionsRouter);
router.use("/:id/panel-scores", guardProjectSection("procurement"), projectPanelScoresRouter);
router.use("/:id/tender-log", guardProjectSection("procurement"), projectTenderLogRouter);
router.use("/:id/archive-links", projectArchiveLinksRouter);

router.get("/", async (_req, res) => {
  const projects = await prisma.project.findMany({
    orderBy: { updatedAt: "desc" },
    include: {
      tasks: { select: { id: true, status: true } },
      createdBy: { select: { id: true, name: true } },
    },
  });
  res.json(projects);
});

router.get("/:id", async (req, res) => {
  const project = await prisma.project.findUnique({
    where: { id: req.params.id },
    include: {
      tasks: { orderBy: [{ status: "asc" }, { dueDate: "asc" }] },
      createdBy: { select: { id: true, name: true } },
    },
  });
  if (!project) return res.status(404).json({ error: "Project not found" });
  res.json(project);
});

router.get("/:id/activity", async (req, res) => {
  const entries = await prisma.activityLog.findMany({
    where: { projectId: req.params.id },
    orderBy: { createdAt: "desc" },
    take: 50,
  });
  const open = await canAccessSection(req, req.params.id, "procurement");
  res.json(open ? entries : entries.filter((e) => !isProcurementActivity(e.action)));
});

router.get("/:id/attachments", async (req, res) => {
  const attachments = await prisma.attachment.findMany({
    where: { projectId: req.params.id },
    orderBy: { createdAt: "desc" },
  });
  res.json(attachments);
});

router.post(
  "/:id/attachments",
  async (req, res, next) => {
    const project = await prisma.project.findUnique({ where: { id: String(req.params.id) } });
    if (!project) return res.status(404).json({ error: "Project not found" });
    res.locals.projectName = project.name;
    next();
  },
  upload.single("file"),
  async (req, res) => {
    if (!req.file) {
      return res.status(400).json({ error: "No file uploaded" });
    }

    // The file is already on disk by now, so a refusal has to remove it.
    const uploadedPath = req.file.path;
    const refuse = (error: string) => {
      fs.unlink(uploadedPath, () => {});
      return res.status(400).json({ error });
    };

    let meetingMinutesId: string | null = null;
    if (typeof req.body.meetingMinutesId === "string" && req.body.meetingMinutesId) {
      const meeting = await prisma.meetingMinutes.findFirst({
        where: { id: req.body.meetingMinutesId, projectId: String(req.params.id) },
        select: { id: true },
      });
      if (!meeting) return refuse("Meeting not found on this project");
      meetingMinutesId = meeting.id;
    }

    // A file uploaded against one of this project's RFIs.
    let rfiId: string | null = null;
    if (typeof req.body.rfiId === "string" && req.body.rfiId) {
      const rfi = await prisma.rfi.findFirst({
        where: { id: req.body.rfiId, projectId: String(req.params.id) },
        select: { id: true },
      });
      if (!rfi) return refuse("RFI not found on this project");
      rfiId = rfi.id;
    }

    // An image attached to one of this project's tasks.
    let taskId: string | null = null;
    if (typeof req.body.taskId === "string" && req.body.taskId) {
      const task = await prisma.task.findFirst({
        where: { id: req.body.taskId, projectId: String(req.params.id) },
        select: { id: true },
      });
      if (!task) return refuse("Task not found on this project");
      if (!req.file.mimetype.startsWith("image/")) {
        return refuse("Only images can be attached to a task");
      }
      taskId = task.id;
    }

    // A photo or file on one of this project's defects.
    let defectId: string | null = null;
    if (typeof req.body.defectId === "string" && req.body.defectId) {
      const defect = await prisma.defectItem.findFirst({
        where: { id: req.body.defectId, projectId: String(req.params.id) },
        select: { id: true },
      });
      if (!defect) return refuse("Defect not found on this project");
      defectId = defect.id;
    }

    const { id, earlier, error } = await sentBefore("attachment", req.body.id);
    if (error) return refuse(error);
    if (earlier) {
      fs.unlink(uploadedPath, () => {});
      return res.json(earlier);
    }

    const attachment = await prisma.attachment.create({
      data: {
        id,
        defectId,
        projectId: String(req.params.id),
        storedFilename: req.file.filename,
        originalName: req.file.originalname,
        mimeType: req.file.mimetype,
        size: req.file.size,
        meetingMinutesId,
        rfiId,
        taskId,
        uploadedById: req.user!.sub,
        uploadedByName: req.user!.name,
      },
    });

    await logActivity({
      projectId: String(req.params.id),
      projectName: res.locals.projectName,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: `uploaded file "${attachment.originalName}"`,
    });

    // Minutes attached to a meeting: list the actions in them to be
    // confirmed (nothing is added yet — see minutesActionImport.ts). Never
    // fails the upload itself — a file it can't read just offers none.
    let actionImport: ActionImportPreview | StillReading | { error: string } | undefined;
    if (meetingMinutesId && canReadMinutes(attachment.originalName)) {
      try {
        const result = await waitForReading(await startReading({ path: req.file.path }, attachment.originalName));
        actionImport =
          "html" in result
            ? await previewMinutesActions({ meetingId: meetingMinutesId, fileName: attachment.originalName, html: result.html })
            : result; // a long scan: the page asks for its actions when it's read
      } catch (err) {
        console.error("Importing actions from minutes failed:", err);
        actionImport = { error: "Couldn't read actions from this document" };
      }
    }

    res.status(201).json(actionImport ? { ...attachment, actionImport } : attachment);
  }
);

router.post("/", async (req, res) => {
  try {
    // createdById is server-assigned, never taken from the request body —
    // otherwise a client could claim a project was created by someone else.
    const data = pickFields(req.body, PROJECT_FIELDS);
    if (!hasText(data.name)) return res.status(400).json({ error: "Give the project a name" });
    const dlpError = normaliseDlpMonths(data);
    if (dlpError) return res.status(400).json({ error: dlpError });
    const managerError = await resolveProjectManager(data);
    if (managerError) return res.status(400).json({ error: managerError });
    const setup = await findSetup(req, req.body);
    if ("error" in setup) return res.status(400).json({ error: setup.error });
    // All or nothing: never a project with half of its set-up.
    const { project, started } = await prisma.$transaction(
      async (tx) => {
        const project = await tx.project.create({ data: { ...(data as ProjectData), createdById: req.user!.sub } });
        return { project, started: await setup.run(tx, project) };
      },
      { timeout: 30_000 }
    );
    await logActivity({
      projectId: project.id,
      projectName: project.name,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: `created the project${started}`,
    });
    res.status(201).json(project);
  } catch (err) {
    res.status(400).json({ error: describeError(err)?.message ?? "Invalid project data" });
  }
});

// Defects liability months: a whole number from 0 to 120, or blank (the
// default of 12). Returns an error message, or null when it's fine.
function normaliseDlpMonths(data: Record<string, unknown>): string | null {
  if (!("defectsLiabilityMonths" in data)) return null;
  const v = data.defectsLiabilityMonths;
  if (v === null || v === undefined || v === "") {
    data.defectsLiabilityMonths = null;
    return null;
  }
  const n = Number(v);
  if (!Number.isInteger(n) || n < 0 || n > 120) {
    return "Defects liability period must be a whole number of months from 0 to 120";
  }
  data.defectsLiabilityMonths = n;
  return null;
}

router.put("/:id", async (req, res) => {
  const before = await prisma.project.findUnique({ where: { id: req.params.id } });
  if (!before) return res.status(404).json({ error: "Project not found" });
  if (!canModifyProject(before, req.user!)) {
    return res
      .status(403)
      .json({ error: "Only the project's creator or an admin can edit it" });
  }

  try {
    // createdById can't be reassigned through an edit.
    const data = pickFields(req.body, PROJECT_FIELDS);
    if ("name" in data && !hasText(data.name)) return res.status(400).json({ error: "Give the project a name" });
    const dlpError = normaliseDlpMonths(data);
    if (dlpError) return res.status(400).json({ error: dlpError });
    const managerError = await resolveProjectManager(data);
    if (managerError) return res.status(400).json({ error: managerError });
    const project = await prisma.project.update({
      where: { id: req.params.id },
      data,
    });
    await logActivity({
      projectId: project.id,
      projectName: project.name,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: describeProjectChanges(before, data),
    });
    await recordChanges({
      projectId: before.id,
      entityType: "project",
      entityId: req.params.id,
      entityLabel: before.name,
      before: before as unknown as Record<string, unknown>,
      after: data as Record<string, unknown>,
      fields: ["name","status","projectNumber","bpRefNo","assetType","projectManager","projectDirector","projectSponsor","location","contractor","consultant","trimFolder","budget","latestApprovedBudget","contingency","contractValue","startDate","targetCompletionDate","actualCompletionDate","defectsLiabilityMonths"],
      user: req.user!,
    });
    res.json(project);
  } catch (err) {
    res.status(400).json({ error: describeError(err)?.message ?? "Unable to update project" });
  }
});

router.delete("/:id", async (req, res) => {
  const project = await prisma.project.findUnique({ where: { id: req.params.id } });
  if (!project) return res.status(404).json({ error: "Project not found" });
  if (!canModifyProject(project, req.user!)) {
    return res
      .status(403)
      .json({ error: "Only the project's creator or an admin can delete it" });
  }

  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: "deleted the project",
  });
  await recycle("project", req.params.id, req.user!);

  res.status(204).send();
});

export default router;
