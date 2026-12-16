import { Router } from "express";
import { prisma } from "../prisma";
import { logActivity } from "../activityLog";
import { DEFAULT_SHARE_DAYS, SHARE_DAYS, SHARE_ENTITY_TYPES, ShareEntityType, newShareToken, shareLinkState, shareUrl } from "../shareLinks";

// Making and revoking contractor share links (signed-in staff; Viewers are
// blocked by readOnlyGuarded). Mounted at /api/share-links.
const router = Router();

async function findEntity(entityType: ShareEntityType, entityId: string) {
  if (entityType === "rfi") {
    const r = await prisma.rfi.findUnique({ where: { id: entityId }, include: { project: { select: { id: true, name: true } } } });
    return r ? { project: r.project, label: `${r.rfiNumber}: ${r.subject}` } : null;
  }
  const d = await prisma.defectItem.findUnique({ where: { id: entityId }, include: { project: { select: { id: true, name: true } } } });
  return d ? { project: d.project, label: d.title } : null;
}

const view = (l: { id: string; recipientName: string; recipientEmail: string | null; expiresAt: Date; revokedAt: Date | null; revokedByName: string | null; lastUsedAt: Date | null; responseCount: number; createdByName: string; createdAt: Date }) => ({
  id: l.id,
  recipientName: l.recipientName,
  recipientEmail: l.recipientEmail,
  expiresAt: l.expiresAt,
  revokedAt: l.revokedAt,
  revokedByName: l.revokedByName,
  lastUsedAt: l.lastUsedAt,
  responseCount: l.responseCount,
  createdByName: l.createdByName,
  createdAt: l.createdAt,
  state: shareLinkState(l),
});

// GET /api/share-links?entityType=rfi&entityId=...
router.get("/", async (req, res) => {
  const { entityType, entityId } = req.query;
  if (!SHARE_ENTITY_TYPES.includes(entityType as ShareEntityType) || typeof entityId !== "string") {
    return res.status(400).json({ error: "entityType and entityId are required" });
  }
  const links = await prisma.shareLink.findMany({ where: { entityType: entityType as string, entityId }, orderBy: { createdAt: "desc" } });
  res.json(links.map(view));
});

// POST /api/share-links { entityType, entityId, recipientName, recipientEmail?, days? }
// The response carries the token once; it can't be retrieved again.
router.post("/", async (req, res) => {
  const b = req.body as Record<string, unknown>;
  const entityType = b.entityType as ShareEntityType;
  if (!SHARE_ENTITY_TYPES.includes(entityType) || typeof b.entityId !== "string") {
    return res.status(400).json({ error: "Share an RFI or a defect" });
  }
  const recipientName = typeof b.recipientName === "string" ? b.recipientName.trim().slice(0, 120) : "";
  if (!recipientName) return res.status(400).json({ error: "Who is the link for? Add their name and company." });
  const recipientEmail = typeof b.recipientEmail === "string" && b.recipientEmail.trim() ? b.recipientEmail.trim().slice(0, 200) : null;
  const days = SHARE_DAYS.includes(Number(b.days)) ? Number(b.days) : DEFAULT_SHARE_DAYS;
  const entity = await findEntity(entityType, b.entityId);
  if (!entity) return res.status(404).json({ error: "Not found" });

  const { token, hash } = newShareToken();
  const link = await prisma.shareLink.create({
    data: {
      projectId: entity.project.id,
      entityType,
      entityId: b.entityId,
      tokenHash: hash,
      recipientName,
      recipientEmail,
      expiresAt: new Date(Date.now() + days * 86400000),
      createdById: req.user!.sub,
      createdByName: req.user!.name,
    },
  });
  await logActivity({
    projectId: entity.project.id,
    projectName: entity.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `shared ${entityType === "rfi" ? "RFI" : "defect"} "${entity.label}" with ${recipientName} for ${days} days`,
  });
  res.status(201).json({ ...view(link), token, url: shareUrl(token) });
});

// DELETE /api/share-links/:id revokes the link (it stays in the list).
router.delete("/:id", async (req, res) => {
  const link = await prisma.shareLink.findUnique({ where: { id: req.params.id }, include: { project: { select: { name: true } } } });
  if (!link) return res.status(404).json({ error: "Not found" });
  if (!link.revokedAt) {
    await prisma.shareLink.update({ where: { id: link.id }, data: { revokedAt: new Date(), revokedByName: req.user!.name } });
    await logActivity({
      projectId: link.projectId,
      projectName: link.project.name,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: `revoked the share link for ${link.recipientName}`,
    });
  }
  res.status(204).send();
});

export default router;
