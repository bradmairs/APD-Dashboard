import { errorHandler } from "./errors";
import compression from "compression";
import { batchRouter } from "./routes/batch";
import contractorPortalRouter from "./routes/contractorPortal";
import contractorsRouter from "./routes/contractors";
import approvalsRouter from "./routes/approvals";
import commentsRouter from "./routes/comments";
import historyRouter from "./routes/history";
import recycleBinRouter from "./routes/recycleBin";
import { backUp } from "./backup";
import { purgeExpired } from "./recycleBin";
import notesRouter from "./routes/notes";
import governanceRouter from "./routes/governance";
import shareLinksRouter from "./routes/shareLinks";
import publicShareRouter from "./routes/publicShare";
import adminSettingsRouter, { demoStatusRouter } from "./routes/adminSettings";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import { forgetOldPageErrors, pageErrorsRouter } from "./pageErrors";
import cookieParser from "cookie-parser";
import cron from "node-cron";
import { sendDigestEmails } from "./digest";
import authRouter from "./routes/auth";
import projectsRouter from "./routes/projects";
import { tasksRouter } from "./routes/tasks";
import { reportsRouter } from "./routes/monthlyReports";
import { milestonesRouter } from "./routes/milestones";
import { cashFlowRouter } from "./routes/cashFlow";
import { siteVisitsRouter } from "./routes/siteVisits";
import { siteVisitPhotosRouter } from "./routes/siteVisitPhotos";
import { variationsRouter } from "./routes/variations";
import { risksRouter } from "./routes/risks";
import { actionItemsRouter } from "./routes/actionItems";
import { stakeholdersRouter } from "./routes/stakeholders";
import { permitsRouter } from "./routes/permits";
import { lessonsLearnedRouter } from "./routes/lessonsLearned";
import { sqeRouter } from "./routes/sqe";
import { eotClaimsRouter } from "./routes/eotClaims";
import { delaysRouter } from "./routes/delays";
import { checklistItemsRouter } from "./routes/checklistItems";
import { defectsRouter } from "./routes/defects";
import { paymentClaimsRouter } from "./routes/paymentClaims";
import { insuranceWarrantiesRouter } from "./routes/insuranceWarranties";
import { rfisRouter } from "./routes/rfis";
import { documentsRouter } from "./routes/documents";
import { communityEnquiriesRouter } from "./routes/communityEnquiries";
import { subcontractorsRouter } from "./routes/subcontractors";
import { contractsRouter } from "./routes/contracts";
import { meetingMinutesRouter } from "./routes/meetingMinutes";
import { correspondenceRouter } from "./routes/correspondence";
import { trainingRecordsRouter } from "./routes/trainingRecords";
import { performanceReviewsRouter } from "./routes/performanceReviews";
import { toolboxTalksRouter } from "./routes/toolboxTalks";
import { environmentalMonitoringRouter } from "./routes/environmentalMonitoring";
import { safetyInspectionsRouter } from "./routes/safetyInspections";
import { tenderPackagesRouter } from "./routes/tenderPackages";
import { searchRouter } from "./routes/search";
import { archiveLinksRouter, archiveSearchRouter } from "./routes/archiveLinks";
import activityRouter from "./routes/activity";
import attachmentsRouter from "./routes/attachments";
import usersRouter from "./routes/users";
import taskTemplatesRouter from "./routes/taskTemplates";
import toolSuggestionsRouter from "./routes/toolSuggestions";
import userOptionsRouter from "./routes/userOptions";
import trimLinksRouter from "./routes/trimLinks";
import { tenderSubmissionsRouter } from "./routes/tenderSubmissions";
import { tenderLogRouter } from "./routes/tenderLog";
import { amendmentsRouter } from "./routes/projectHistory";
import sharePointRouter from "./routes/sharepoint";
import { prisma } from "./prisma";
import { rejectImpossibleDates } from "./requestBody";
import { mergeEdits } from "./editClash";
import { requireAuth } from "./middleware/requireAuth";
import { requireAdmin } from "./middleware/requireAdmin";
import { blockViewerMutations } from "./middleware/blockViewerMutations";

const app = express();
const port = process.env.PORT ? Number(process.env.PORT) : 4000;

// The only way this process ever receives a request is via the frontend
// container's nginx (see frontend/nginx.conf), which sits directly in
// front of it on the Docker network — so there's exactly one hop to
// trust. This makes req.ip (and the login rate limiter, which keys on
// it) read the real client IP from X-Forwarded-For instead of treating
// every request as coming from that one proxy. If you put another
// reverse proxy in front of the frontend container (e.g. a corporate
// load balancer), make sure it forwards/appends X-Forwarded-For too —
// nginx.conf already chains onto whatever it receives.
app.set("trust proxy", 1);

// Baseline HTTP security headers (HSTS, X-Content-Type-Options,
// X-Frame-Options, a default CSP, etc.) — cheap defense in depth for a
// JSON API, and matters more once this is reachable from the open
// internet rather than just a trusted LAN.
app.use(helmet());

// The SPA never actually makes a cross-origin request to this API: in
// both local dev (Vite's proxy, vite.config.ts) and the shipped
// container (frontend/nginx.conf's /api/ proxy), the browser always
// talks to this backend through the same origin it loaded the page
// from. So nothing legitimate needs CORS at all, and the safe default is
// to disable cross-origin access entirely unless FRONTEND_URL is set —
// e.g. for a separately-hosted frontend, or testing against this API
// from another origin.
const corsOrigin = process.env.FRONTEND_URL || false;
app.use(cors({ origin: corsOrigin, credentials: true }));
// Compress responses (JSON lists can be large); the GVW deployment has no
// nginx in front to do it.
app.use(compression());
app.use(express.json({ limit: "2mb" }));
app.use(cookieParser());
// Express 5 leaves req.body undefined when a request has none; the routes
// expect an empty object.
app.use((req, _res, next) => {
  req.body ??= {};
  next();
});
app.use(rejectImpossibleDates);

// Also checks the database, so Docker's healthcheck notices when it's gone.
app.get("/api/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: "ok" });
  } catch {
    res.status(503).json({ status: "database unavailable" });
  }
});

// Deployment settings the frontend needs. TRIM_RECORD_URL turns TRIM
// record numbers into links: a web address with {record} where the number
// goes, e.g. https://trim.gvw.local/CMWebClient/Record?uri={record}. Only
// an http(s) template is passed on.
app.get("/api/config", requireAuth, (_req, res) => {
  const template = process.env.TRIM_RECORD_URL?.trim() || "";
  res.json({
    trimRecordUrl: /^https?:\/\/\S+$/i.test(template) && template.includes("{record}") ? template : null,
  });
});

// The Viewer role gets full read access but no create/update/delete anywhere
// in the main app — enforced here in one place rather than in each of the
// several dozen register routers below. AI (query, not mutation) is
// intentionally left off this list.
const readOnlyGuarded = [requireAuth, blockViewerMutations];

app.use("/api/auth", authRouter);
// The contractor portal: its own accounts and sign-in, never staff ones.
app.use("/api/contractor", contractorPortalRouter);
// Contractor share links: no sign-in, one record per link (5.3).
app.use("/api/share", publicShareRouter);
app.use("/api/projects", readOnlyGuarded, mergeEdits("Project"), projectsRouter);
app.use("/api/tasks", readOnlyGuarded, mergeEdits("Task"), tasksRouter);
app.use("/api/reports", readOnlyGuarded, reportsRouter);
app.use("/api/milestones", readOnlyGuarded, mergeEdits("Milestone"), milestonesRouter);
app.use("/api/cashflow", readOnlyGuarded, cashFlowRouter);
app.use("/api/site-visits", readOnlyGuarded, mergeEdits("SiteVisit"), siteVisitsRouter);
app.use("/api/site-visit-photos", readOnlyGuarded, siteVisitPhotosRouter);
app.use("/api/variations", readOnlyGuarded, mergeEdits("Variation"), variationsRouter);
app.use("/api/risks", readOnlyGuarded, mergeEdits("Risk"), risksRouter);
app.use("/api/action-items", readOnlyGuarded, mergeEdits("ActionItem"), actionItemsRouter);
app.use("/api/stakeholders", readOnlyGuarded, mergeEdits("Stakeholder"), stakeholdersRouter);
app.use("/api/permits", readOnlyGuarded, mergeEdits("Permit"), permitsRouter);
app.use("/api/lessons-learned", readOnlyGuarded, mergeEdits("LessonLearned"), lessonsLearnedRouter);
app.use("/api/sqe", readOnlyGuarded, mergeEdits("SqeRecord"), sqeRouter);
app.use("/api/eot-claims", readOnlyGuarded, mergeEdits("EotClaim"), eotClaimsRouter);
app.use("/api/delays", readOnlyGuarded, mergeEdits("Delay"), delaysRouter);
app.use("/api/checklist-items", readOnlyGuarded, mergeEdits("ChecklistItem"), checklistItemsRouter);
app.use("/api/defects", readOnlyGuarded, mergeEdits("DefectItem"), defectsRouter);
app.use("/api/payment-claims", readOnlyGuarded, mergeEdits("PaymentClaim"), paymentClaimsRouter);
app.use("/api/insurance-warranties", readOnlyGuarded, mergeEdits("InsuranceWarranty"), insuranceWarrantiesRouter);
app.use("/api/rfis", readOnlyGuarded, mergeEdits("Rfi"), rfisRouter);
app.use("/api/documents", readOnlyGuarded, mergeEdits("DocumentRecord"), documentsRouter);
app.use("/api/community-enquiries", readOnlyGuarded, mergeEdits("CommunityEnquiry"), communityEnquiriesRouter);
app.use("/api/subcontractors", readOnlyGuarded, mergeEdits("Subcontractor"), subcontractorsRouter);
app.use("/api/contracts", readOnlyGuarded, mergeEdits("ContractRecord"), contractsRouter);
app.use("/api/meeting-minutes", readOnlyGuarded, mergeEdits("MeetingMinutes"), meetingMinutesRouter);
app.use("/api/correspondence", readOnlyGuarded, mergeEdits("Correspondence"), correspondenceRouter);
app.use("/api/training-records", readOnlyGuarded, mergeEdits("TrainingRecord"), trainingRecordsRouter);
app.use("/api/performance-reviews", readOnlyGuarded, mergeEdits("PerformanceReview"), performanceReviewsRouter);
app.use("/api/toolbox-talks", readOnlyGuarded, mergeEdits("ToolboxTalk"), toolboxTalksRouter);
app.use("/api/environmental-monitoring", readOnlyGuarded, mergeEdits("EnvironmentalMonitoringRecord"), environmentalMonitoringRouter);
app.use("/api/safety-inspections", readOnlyGuarded, mergeEdits("SafetyInspection"), safetyInspectionsRouter);
app.use("/api/tender-packages", readOnlyGuarded, mergeEdits("TenderPackage"), tenderPackagesRouter);
app.use("/api/tender-submissions", readOnlyGuarded, tenderSubmissionsRouter);
app.use("/api/tender-log", readOnlyGuarded, mergeEdits("TenderLogEntry"), tenderLogRouter);
app.use("/api/amendments", readOnlyGuarded, mergeEdits("ProjectAmendment"), amendmentsRouter);
app.use("/api/trim-links", readOnlyGuarded, trimLinksRouter);
app.use("/api/search", requireAuth, searchRouter);
app.use("/api/archive-links", readOnlyGuarded, archiveLinksRouter);
app.use("/api/archive-search", requireAuth, archiveSearchRouter);
app.use("/api/activity", requireAuth, activityRouter);
app.use("/api/attachments", readOnlyGuarded, attachmentsRouter);
app.use("/api/users", requireAuth, requireAdmin, usersRouter);
app.use("/api/admin/settings", requireAuth, requireAdmin, adminSettingsRouter);
app.use("/api/page-errors", requireAuth, pageErrorsRouter);
app.use("/api/demo-status", requireAuth, demoStatusRouter);
app.use("/api/contractors", readOnlyGuarded, contractorsRouter);
app.use("/api/share-links", readOnlyGuarded, shareLinksRouter);
app.use("/api/task-templates", readOnlyGuarded, taskTemplatesRouter);
// Deliberately not readOnlyGuarded: Viewers can make suggestions too (see
// routes/toolSuggestions.ts for who can edit what).
app.use("/api/tool-suggestions", requireAuth, toolSuggestionsRouter);
app.use("/api/sharepoint", requireAuth, sharePointRouter);
app.use("/api/user-options", requireAuth, userOptionsRouter);
app.use("/api/batch", requireAuth, batchRouter(port));
app.use("/api/approvals", readOnlyGuarded, approvalsRouter);
app.use("/api/comments", readOnlyGuarded, commentsRouter);
app.use("/api/history", requireAuth, historyRouter);
app.use("/api/recycle-bin", readOnlyGuarded, recycleBinRouter);
app.use("/api/notes", readOnlyGuarded, mergeEdits("ProjectNote"), notesRouter);
for (const [path, model] of [["benefits", "Benefit"], ["quality", "QualityRequirement"], ["land", "LandIssue"]] as const) {
  app.use(`/api/governance/${path}`, readOnlyGuarded, mergeEdits(model));
}
app.use("/api/governance", readOnlyGuarded, governanceRouter);

// Turns anything thrown by a route (upload rejections, invalid values,
// unexpected errors) into clean JSON — see errors.ts.
app.use(errorHandler);

const server = app.listen(port, () => {
  console.log(`APD dashboard API listening on port ${port}`);
});

// Last line of defence for errors outside a request (a background job, a
// fire-and-forget call): log it and keep serving, rather than ending the
// process and signing everyone's work out from under them.
process.on("unhandledRejection", (err) => console.error("Unhandled rejection:", err));

// `docker compose up -d` stops the old container with SIGTERM: finish the
// requests in progress before exiting, so nobody's save is cut off.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(0), 8000).unref();
  });
}

// Overnight housekeeping: back up, then empty what's been in the recycle bin
// for 30 days (in that order, so the backup still has it).
const backupCron = cron.validate(process.env.BACKUP_CRON || "") ? process.env.BACKUP_CRON! : "15 1 * * *";
cron.schedule(backupCron, async () => {
  await backUp().catch(() => {}); // recorded for Admin settings
  await purgeExpired().catch((err) => console.error("Emptying the recycle bin failed:", err));
  await forgetOldPageErrors().catch((err) => console.error("Clearing old page errors failed:", err));
}, { timezone: "Australia/Melbourne" });

// Fires every day at the configured time (server-local time zone, default
// 7am) and no-ops unless SMTP_HOST is set — see digest.ts. A bad
// DIGEST_CRON value would otherwise throw at startup and take the whole
// API down with it, so it's validated first and only the default is used
// on an invalid override.
const digestCron = process.env.DIGEST_CRON || "0 7 * * *";
if (cron.validate(digestCron)) {
  cron.schedule(digestCron, () => {
    sendDigestEmails().catch((err) => console.error("Digest email run failed:", err));
  });
} else {
  console.error(`Invalid DIGEST_CRON "${digestCron}" — email digest scheduling disabled.`);
}
