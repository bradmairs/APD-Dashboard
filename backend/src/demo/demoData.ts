import fs from "fs";
import bcrypt from "bcryptjs";
import { Prisma, PrismaClient } from "@prisma/client";
import { projectUploadDir } from "../upload";
import { demoProjects, LEGACY_SAMPLE_PROJECTS, DemoContext, DemoUsers, DEMO_GLOBALS } from "./projects";

// Demo data for showing the dashboard off (Admin settings → Demo data).
// Everything it creates is tagged isDemo (projects, users, tool
// suggestions, TRIM links, task templates, general lessons); a project's
// own records hang off it and go with it. Turning demo data off removes
// exactly the tagged rows, so real projects are never touched.

export const DEMO_SETTING_KEY = "demoData";
// Bump when the demo set changes, so "Reset demo data" picks it up.
export const DEMO_VERSION = "2";
export const DEMO_PASSWORD = "ChangeMe123!";

export interface DemoState {
  on: boolean;
  version: string | null;
  changedAt: string | null;
  changedBy: string | null;
}

export async function demoState(prisma: PrismaClient): Promise<DemoState & { counts: Record<string, number> }> {
  const row = await prisma.appSetting.findUnique({ where: { key: DEMO_SETTING_KEY } });
  const v = (row?.value ?? {}) as Partial<DemoState>;
  const [projects, users, suggestions, links, templates, lessons] = await Promise.all([
    prisma.project.count({ where: { isDemo: true } }),
    prisma.user.count({ where: { isDemo: true } }),
    prisma.toolSuggestion.count({ where: { isDemo: true } }),
    prisma.trimLink.count({ where: { isDemo: true } }),
    prisma.taskTemplate.count({ where: { isDemo: true } }),
    prisma.lessonLearned.count({ where: { isDemo: true, projectId: null } }),
  ]);
  return {
    on: projects > 0,
    version: v.version ?? null,
    changedAt: v.changedAt ?? null,
    changedBy: v.changedBy ?? null,
    counts: { projects, users, suggestions, links, templates, lessons },
  };
}

async function saveState(prisma: PrismaClient, on: boolean, by: string) {
  const value = { on, version: on ? DEMO_VERSION : null, changedAt: new Date().toISOString(), changedBy: by };
  await prisma.appSetting.upsert({
    where: { key: DEMO_SETTING_KEY },
    create: { key: DEMO_SETTING_KEY, value, updatedBy: by },
    update: { value, updatedBy: by },
  });
}

// The demo's people. The three sample accounts the first start creates are
// reused (and never removed); the extra demo people are tagged isDemo.
async function demoUsers(prisma: PrismaClient): Promise<DemoUsers> {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const get = async (name: string, email: string, role: "ADMIN" | "MEMBER" | "VIEWER", demo: boolean) => {
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return { id: existing.id, name: existing.name };
    const u = await prisma.user.create({ data: { name, email, passwordHash, role, isDemo: demo } });
    return { id: u.id, name: u.name };
  };
  return {
    nguyen: await get("A. Nguyen", "a.nguyen@example.com", "MEMBER", false),
    patel: await get("S. Patel", "s.patel@example.com", "MEMBER", false),
    wilson: await get("J. Wilson", "j.wilson@example.com", "MEMBER", false),
    admin: await get("Admin", "admin@example.com", "ADMIN", false),
    obrien: await get("M. O'Brien", "m.obrien@example.com", "MEMBER", true),
    thompson: await get("R. Thompson", "r.thompson@example.com", "MEMBER", true),
    viewer: await get("K. Fraser (viewer)", "k.fraser@example.com", "VIEWER", true),
  };
}

export async function turnDemoOn(prisma: PrismaClient, by: { id: string; name: string }) {
  const state = await demoState(prisma);
  if (state.on) return { created: 0, alreadyOn: true };
  const users = await demoUsers(prisma);
  const now = new Date();

  // The five sample projects older installs were seeded with become part of
  // the demo (matched exactly by name and description) instead of sitting
  // beside a second copy.
  for (const legacy of LEGACY_SAMPLE_PROJECTS) {
    const match = await prisma.project.findFirst({ where: { name: legacy.name, description: legacy.description, isDemo: false } });
    if (match) await prisma.project.update({ where: { id: match.id }, data: { isDemo: true } });
  }

  let created = 0;
  for (const spec of demoProjects(now)) {
    const existing = await prisma.project.findFirst({ where: { name: spec.project.name, isDemo: true } });
    const managerId = spec.manager ? users[spec.manager].id : null;
    const data = {
      ...spec.project,
      projectManager: spec.manager ? users[spec.manager].name : null,
      projectManagerId: managerId,
      createdById: managerId,
      isDemo: true,
      // Dated from its start, so "new this month" counts look real.
      createdAt: (spec.project.startDate as Date | undefined) ?? now,
    } as Prisma.ProjectUncheckedCreateInput;
    const project = existing
      ? await prisma.project.update({ where: { id: existing.id }, data: data as Prisma.ProjectUncheckedUpdateInput })
      : await prisma.project.create({ data });
    if (!existing) created++;
    const ctx: DemoContext = { prisma, project, users, now };
    await spec.build(ctx);
  }
  await DEMO_GLOBALS({ prisma, users, now });
  await saveState(prisma, true, by.name);
  return { created, alreadyOn: false };
}

export async function turnDemoOff(prisma: PrismaClient, by: { id: string; name: string }) {
  const projects = await prisma.project.findMany({ where: { isDemo: true }, select: { id: true } });
  const ids = projects.map((p) => p.id);
  const demoUserIds = (await prisma.user.findMany({ where: { isDemo: true }, select: { id: true } })).map((u) => u.id);
  await prisma.$transaction([
    // The activity trail outlives deleted projects on purpose; demo entries
    // shouldn't, so they go first.
    prisma.activityLog.deleteMany({ where: { OR: [{ projectId: { in: ids } }, { userId: { in: demoUserIds } }] } }),
    prisma.project.deleteMany({ where: { id: { in: ids } } }),
    prisma.toolSuggestion.deleteMany({ where: { isDemo: true } }),
    prisma.trimLink.deleteMany({ where: { isDemo: true } }),
    prisma.taskTemplate.deleteMany({ where: { isDemo: true } }),
    prisma.lessonLearned.deleteMany({ where: { isDemo: true } }),
    prisma.recycledItem.deleteMany({ where: { OR: [{ isDemo: true }, { projectId: { in: ids } }] } }),
    prisma.contractorAccount.deleteMany({ where: { isDemo: true } }),
    prisma.user.deleteMany({ where: { isDemo: true, id: { not: by.id } } }),
  ]);
  for (const id of ids) fs.rmSync(projectUploadDir(id), { recursive: true, force: true });
  await saveState(prisma, false, by.name);
  return { removedProjects: ids.length };
}
