import { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { prisma } from "./prisma";
import { COOKIE_NAME } from "./auth";

// Password locks on sensitive sections of a project (see the SectionLock
// model). A locked section's data is left out of every list and refused for
// every change until the user unlocks it with the section's password (or an
// admin uses the override). Unlocking issues a signed cookie listing the
// "projectId:section" grants for that user, valid for UNLOCK_HOURS.

export const LOCKABLE_SECTIONS = ["procurement"] as const;
export type LockableSection = (typeof LOCKABLE_SECTIONS)[number];

export const UNLOCK_COOKIE = `${COOKIE_NAME}_unlock`;
const UNLOCK_HOURS = 8;

interface UnlockPayload {
  sub: string;
  grants: string[];
  kind: "section-unlock";
}

function secret(): string {
  return `${process.env.JWT_SECRET}:section-unlock`;
}

export function grantsFor(req: Request): Set<string> {
  const token = req.cookies?.[UNLOCK_COOKIE];
  if (!token || !req.user) return new Set();
  try {
    const payload = jwt.verify(token, secret()) as UnlockPayload;
    if (payload.kind !== "section-unlock" || payload.sub !== req.user.sub) return new Set();
    return new Set(payload.grants);
  } catch {
    return new Set();
  }
}

export function writeGrants(req: Request, res: Response, grants: Set<string>) {
  if (grants.size === 0) {
    res.clearCookie(UNLOCK_COOKIE);
    return;
  }
  const token = jwt.sign(
    { sub: req.user!.sub, grants: [...grants], kind: "section-unlock" } satisfies UnlockPayload,
    secret(),
    { expiresIn: `${UNLOCK_HOURS}h` }
  );
  res.cookie(UNLOCK_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: UNLOCK_HOURS * 60 * 60 * 1000,
  });
}

export const grantKey = (projectId: string, section: LockableSection) => `${projectId}:${section}`;

export async function canAccessSection(
  req: Request,
  projectId: string,
  section: LockableSection
): Promise<boolean> {
  const lock = await prisma.sectionLock.findUnique({
    where: { projectId_section: { projectId, section } },
    select: { id: true },
  });
  return !lock || grantsFor(req).has(grantKey(projectId, section));
}

// Projects whose section is locked and not unlocked by this user — for
// leaving their data out of portfolio-wide lists.
export async function hiddenProjectIds(req: Request, section: LockableSection): Promise<Set<string>> {
  const locks = await prisma.sectionLock.findMany({ where: { section }, select: { projectId: true } });
  const grants = grantsFor(req);
  return new Set(locks.map((l) => l.projectId).filter((id) => !grants.has(grantKey(id, section))));
}

// While procurement is locked, its lines stay out of the activity feeds.
export const isProcurementActivity = (action: string) => /tender|procurement/i.test(action);

export function lockedResponse(res: Response) {
  return res.status(423).json({
    error: "This section is password protected. Unlock it on the project's Procurement tab first.",
    locked: true,
  });
}

// For project-scoped routers (req.params.id is the project): lists come
// back empty and changes are refused while the section is locked.
export function guardProjectSection(section: LockableSection) {
  return async (req: Request<{ id: string }>, res: Response, next: NextFunction) => {
    if (await canAccessSection(req, req.params.id, section)) return next();
    if (req.method === "GET") return res.json([]);
    return lockedResponse(res);
  };
}
