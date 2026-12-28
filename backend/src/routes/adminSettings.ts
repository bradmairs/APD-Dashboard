import { Router } from "express";
import { prisma } from "../prisma";
import { demoState, turnDemoOff, turnDemoOn, DEMO_PASSWORD } from "../demo/demoData";
import { DEMO_LOCK_PASSWORD } from "../demo/projects";
import { backUp, backupStatus } from "../backup";
import { approvalLimits, limitsAreOn, saveApprovalLimits } from "../approvalLimits";
import { saveTenderDefaults, tenderDefaults } from "../tenderDefaults";
import { pageErrorsAdminRouter } from "../pageErrors";
import { logActivity } from "../activityLog";

// Admin settings (5.2). Mounted at /api/admin/settings behind requireAdmin.
const router = Router();

let busy = false;

router.get("/demo-data", async (_req, res) => {
  res.json({ ...(await demoState(prisma)), demoPassword: DEMO_PASSWORD, lockPassword: DEMO_LOCK_PASSWORD });
});

// PUT { on: true | false } or { reset: true } (off, then on again with
// fresh dates).
router.put("/demo-data", async (req, res) => {
  if (busy) return res.status(409).json({ error: "Demo data is already being changed. Try again in a moment." });
  const { on, reset } = req.body as { on?: unknown; reset?: unknown };
  if (typeof on !== "boolean" && reset !== true) return res.status(400).json({ error: "Send on: true or false, or reset: true" });
  const by = { id: req.user!.sub, name: req.user!.name };
  busy = true;
  try {
    if (reset === true || on === false) await turnDemoOff(prisma, by);
    if (reset === true || on === true) await turnDemoOn(prisma, by);
    await logActivity({
      projectId: null,
      projectName: "Admin settings",
      userId: by.id,
      userName: by.name,
      action: reset === true ? "reset the demo data" : on ? "turned demo data on" : "turned demo data off",
    });
    res.json({ ...(await demoState(prisma)), demoPassword: DEMO_PASSWORD, lockPassword: DEMO_LOCK_PASSWORD });
  } catch (err) {
    console.error("demo data change failed", err);
    res.status(500).json({ error: "Couldn't change the demo data. Check the server log." });
  } finally {
    busy = false;
  }
});

// Backups: when they last worked, what's kept, and "Back up now".
router.get("/backups", async (_req, res) => {
  res.json(await backupStatus());
});

router.post("/backups", async (_req, res) => {
  await backUp().catch(() => {}); // the status says what went wrong
  res.json(await backupStatus());
});

// PUT { people: [{ userId, limit: number | null }] }: null is any amount, and
// an empty list turns limits off.
router.put("/approval-limits", async (req, res) => {
  const wrong = await saveApprovalLimits((req.body as { people?: unknown }).people, req.user!.name);
  if (wrong) return res.status(400).json({ error: wrong });
  await logActivity({
    projectId: null,
    projectName: "Admin settings",
    userId: req.user!.sub,
    userName: req.user!.name,
    action: "changed the variation approval limits",
  });
  res.json({ on: await limitsAreOn(), people: await approvalLimits() });
});

// PUT { marketToAwardMonths, criteria }: what new tenders start from.
router.put("/tender-defaults", async (req, res) => {
  const wrong = await saveTenderDefaults((req.body ?? {}) as Record<string, unknown>, req.user!.name);
  if (wrong) return res.status(400).json({ error: wrong });
  await logActivity({ projectId: null, projectName: "Admin settings", userId: req.user!.sub, userName: req.user!.name, action: "changed the tender defaults" });
  res.json(await tenderDefaults());
});

router.use("/page-errors", pageErrorsAdminRouter);

export default router;

// GET /api/demo-status (any signed-in user): is demo data showing, for the
// banner.
export const demoStatusRouter = Router();
demoStatusRouter.get("/", async (_req, res) => {
  const projects = await prisma.project.count({ where: { isDemo: true } });
  res.json({ on: projects > 0, projects });
});
