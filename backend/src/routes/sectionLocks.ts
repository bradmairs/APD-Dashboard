import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { Request, Response, Router } from "express";
import { prisma } from "../prisma";
import { logActivity } from "../activityLog";
import {
  LOCKABLE_SECTIONS,
  LockableSection,
  grantKey,
  grantsFor,
  writeGrants,
} from "../sectionLocks";

// /api/projects/:id/locks — password locks on a project's sensitive
// sections (see backend/src/sectionLocks.ts).
const router = Router({ mergeParams: true });

type Params = { id: string; section?: string };

const SECTION_LABELS: Record<LockableSection, string> = {
  procurement: "Procurement & Tendering",
};

const MIN_PASSWORD = 6;

// Unlock attempts are throttled per user and project, so a section password
// can't be guessed by brute force (failed attempts only).
const unlockLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  // Signed-in users only (this runs after requireAuth), so key on the user.
  keyGenerator: (req) => `${req.user?.sub ?? "anonymous"}:${req.params.id}`,
  message: { error: "Too many wrong passwords. Try again in 15 minutes." },
});

async function loadProject(id: string) {
  return prisma.project.findUnique({
    where: { id },
    select: { id: true, name: true, projectManagerId: true, createdById: true },
  });
}

// The project's manager sets the password; with no manager linked to a user
// account, whoever created the project. Admins can always manage it.
function canManage(
  project: { projectManagerId: string | null; createdById: string | null },
  user: NonNullable<Request["user"]>
) {
  if (user.role === "ADMIN") return true;
  if (project.projectManagerId) return project.projectManagerId === user.sub;
  return !!project.createdById && project.createdById === user.sub;
}

function sectionOf(req: Request<Params>): LockableSection | null {
  return LOCKABLE_SECTIONS.includes(req.params.section as LockableSection)
    ? (req.params.section as LockableSection)
    : null;
}

router.get("/", async (req: Request<Params>, res: Response) => {
  const project = await loadProject(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  const locks = await prisma.sectionLock.findMany({ where: { projectId: project.id } });
  const grants = grantsFor(req);
  res.json(
    LOCKABLE_SECTIONS.map((section) => {
      const lock = locks.find((l) => l.section === section);
      return {
        section,
        label: SECTION_LABELS[section],
        locked: !!lock,
        unlocked: !lock || grants.has(grantKey(project.id, section)),
        setByName: lock?.setByName ?? null,
        updatedAt: lock?.updatedAt ?? null,
        canManage: canManage(project, req.user!),
        isAdmin: req.user!.role === "ADMIN",
      };
    })
  );
});

// Set or change the password. Changing an existing one needs the current
// password, except for an admin.
router.put("/:section", async (req: Request<Params>, res: Response) => {
  const section = sectionOf(req);
  if (!section) return res.status(404).json({ error: "Unknown section" });
  const project = await loadProject(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  if (!canManage(project, req.user!)) {
    return res.status(403).json({ error: "Only the project manager (or an admin) can set this password" });
  }
  const { password, currentPassword } = req.body as { password?: unknown; currentPassword?: unknown };
  if (typeof password !== "string" || password.length < MIN_PASSWORD) {
    return res.status(400).json({ error: `Use a password of at least ${MIN_PASSWORD} characters` });
  }
  const existing = await prisma.sectionLock.findUnique({
    where: { projectId_section: { projectId: project.id, section } },
  });
  if (existing && req.user!.role !== "ADMIN") {
    if (typeof currentPassword !== "string" || !(await bcrypt.compare(currentPassword, existing.passwordHash))) {
      return res.status(403).json({ error: "The current password is wrong" });
    }
  }
  const passwordHash = await bcrypt.hash(password, 10);
  await prisma.sectionLock.upsert({
    where: { projectId_section: { projectId: project.id, section } },
    create: { projectId: project.id, section, passwordHash, setById: req.user!.sub, setByName: req.user!.name },
    update: { passwordHash, setById: req.user!.sub, setByName: req.user!.name },
  });
  // Whoever set it keeps access for now.
  const grants = grantsFor(req);
  grants.add(grantKey(project.id, section));
  writeGrants(req, res, grants);
  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `${existing ? "changed the password on" : "password protected"} ${SECTION_LABELS[section]}`,
  });
  res.json({ ok: true });
});

router.delete("/:section", async (req: Request<Params>, res: Response) => {
  const section = sectionOf(req);
  if (!section) return res.status(404).json({ error: "Unknown section" });
  const project = await loadProject(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  if (!canManage(project, req.user!)) {
    return res.status(403).json({ error: "Only the project manager (or an admin) can remove this password" });
  }
  const existing = await prisma.sectionLock.findUnique({
    where: { projectId_section: { projectId: project.id, section } },
  });
  if (!existing) return res.status(204).send();
  const { currentPassword } = (req.body ?? {}) as { currentPassword?: unknown };
  if (req.user!.role !== "ADMIN") {
    if (typeof currentPassword !== "string" || !(await bcrypt.compare(currentPassword, existing.passwordHash))) {
      return res.status(403).json({ error: "The current password is wrong" });
    }
  }
  await prisma.sectionLock.delete({ where: { id: existing.id } });
  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `removed the password from ${SECTION_LABELS[section]}`,
  });
  res.status(204).send();
});

router.post("/:section/unlock", unlockLimiter, async (req: Request<Params>, res: Response) => {
  const section = sectionOf(req);
  if (!section) return res.status(404).json({ error: "Unknown section" });
  const lock = await prisma.sectionLock.findUnique({
    where: { projectId_section: { projectId: req.params.id, section } },
  });
  if (!lock) return res.json({ ok: true });
  const { password } = req.body as { password?: unknown };
  if (typeof password !== "string" || !(await bcrypt.compare(password, lock.passwordHash))) {
    return res.status(403).json({ error: "Wrong password" });
  }
  const grants = grantsFor(req);
  grants.add(grantKey(req.params.id, section));
  writeGrants(req, res, grants);
  res.json({ ok: true });
});

// Admin override for a forgotten password: the admin confirms they're
// allowed to open the section, and it's recorded on the project's activity.
router.post("/:section/admin-unlock", async (req: Request<Params>, res: Response) => {
  const section = sectionOf(req);
  if (!section) return res.status(404).json({ error: "Unknown section" });
  if (req.user!.role !== "ADMIN") return res.status(403).json({ error: "Admins only" });
  if ((req.body as { confirm?: unknown })?.confirm !== true) {
    return res.status(400).json({ error: "Confirm that you're authorised to unlock this section" });
  }
  const project = await loadProject(req.params.id);
  if (!project) return res.status(404).json({ error: "Project not found" });
  const grants = grantsFor(req);
  grants.add(grantKey(project.id, section));
  writeGrants(req, res, grants);
  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `used the admin override to unlock ${SECTION_LABELS[section]}`,
  });
  res.json({ ok: true });
});

// Lock it again for this user straight away.
router.post("/:section/relock", async (req: Request<Params>, res: Response) => {
  const section = sectionOf(req);
  if (!section) return res.status(404).json({ error: "Unknown section" });
  const grants = grantsFor(req);
  grants.delete(grantKey(req.params.id, section));
  writeGrants(req, res, grants);
  res.json({ ok: true });
});

export default router;
