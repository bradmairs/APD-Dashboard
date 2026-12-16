import fs from "fs";
import { NextFunction, Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { ShareLink } from "@prisma/client";
import { prisma } from "../prisma";
import { logActivity } from "../activityLog";
import { attachmentFilePath, upload } from "../upload";
import { MAX_RESPONSE_FILES, hashShareToken, looksLikeToken, shareLinkState } from "../shareLinks";

// What a contractor's share link reaches, without signing in (5.3). Mounted
// at /api/share, outside requireAuth. A link opens exactly one RFI or
// defect: it can read a short summary of it (never budgets, risks or other
// records), download the files on that RFI, and send one or more responses
// with files. Expired or revoked links get 410.
const router = Router();

router.use(
  rateLimit({ windowMs: 15 * 60 * 1000, limit: 120, standardHeaders: true, legacyHeaders: false, message: { error: "Too many requests. Try again in a few minutes." } })
);
const respondLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: "Too many responses. Try again in a few minutes." } });

type WithLink = Request<{ token: string; id?: string; attachmentId?: string }> & { shareLink?: ShareLink };

async function resolveLink(req: WithLink, res: Response, next: NextFunction) {
  const { token } = req.params;
  if (!looksLikeToken(token)) return res.status(404).json({ error: "This link isn't valid." });
  const link = await prisma.shareLink.findUnique({ where: { tokenHash: hashShareToken(token) } });
  if (!link) return res.status(404).json({ error: "This link isn't valid." });
  const state = shareLinkState(link);
  if (state !== "active") {
    return res.status(410).json({ error: state === "revoked" ? "This link has been withdrawn. Contact GVW for a new one." : "This link has expired. Contact GVW for a new one." });
  }
  req.shareLink = link;
  // The upload storage files into the project's folder by req.params.id.
  req.params.id = link.projectId;
  next();
}

// The record as the contractor may see it.
async function sharedRecord(link: ShareLink) {
  const project = await prisma.project.findUnique({ where: { id: link.projectId }, select: { name: true, projectManager: true } });
  const responses = await prisma.comment.findMany({
    where: { entityType: link.entityType, entityId: link.entityId, authorId: null, authorName: { endsWith: "(via share link)" } },
    orderBy: { createdAt: "asc" },
    select: { body: true, authorName: true, createdAt: true },
  });
  if (link.entityType === "rfi") {
    const r = await prisma.rfi.findUnique({ where: { id: link.entityId } });
    if (!r) return null;
    const files = await prisma.attachment.findMany({ where: { rfiId: r.id }, select: { id: true, originalName: true, size: true, createdAt: true }, orderBy: { createdAt: "asc" } });
    return {
      kind: "rfi" as const,
      projectName: project?.name ?? "",
      contact: project?.projectManager ?? null,
      title: `${r.rfiNumber}: ${r.subject}`,
      fields: [
        ["Question", r.question],
        ["Raised", r.dateRaised.toISOString().slice(0, 10)],
        ["Response needed by", r.dateRequired?.toISOString().slice(0, 10) ?? null],
        ["Status", r.status === "OPEN" ? "Open" : r.status === "ANSWERED" ? "Answered" : "Closed"],
        ["Response on record", r.response],
      ].filter(([, v]) => v) as [string, string][],
      canMarkDone: r.status === "OPEN",
      doneLabel: "This answers the RFI",
      files,
      responses,
    };
  }
  const d = await prisma.defectItem.findUnique({ where: { id: link.entityId } });
  if (!d) return null;
  const statusLabel: Record<string, string> = { OPEN: "Open", RECTIFIED: "Rectified (awaiting GVW check)", VERIFIED: "Verified and closed", DISPUTED: "Disputed" };
  return {
    kind: "defect" as const,
    projectName: project?.name ?? "",
    contact: project?.projectManager ?? null,
    title: d.title,
    fields: [
      ["Description", d.description],
      ["Location", d.location],
      ["Raised", d.dateRaised.toISOString().slice(0, 10)],
      ["Due", d.dueDate?.toISOString().slice(0, 10) ?? null],
      ["Status", statusLabel[d.status] ?? d.status],
    ].filter(([, v]) => v) as [string, string][],
    canMarkDone: d.status === "OPEN" || d.status === "DISPUTED",
    doneLabel: "The defect has been rectified",
    files: [] as { id: string; originalName: string; size: number; createdAt: Date }[],
    responses,
  };
}

router.get("/:token", resolveLink, async (req: WithLink, res) => {
  const link = req.shareLink!;
  const record = await sharedRecord(link);
  if (!record) return res.status(410).json({ error: "This record is no longer available." });
  await prisma.shareLink.update({ where: { id: link.id }, data: { lastUsedAt: new Date() } });
  res.set("Cache-Control", "no-store");
  res.json({ ...record, recipientName: link.recipientName, expiresAt: link.expiresAt });
});

router.get("/:token/files/:attachmentId", resolveLink, async (req: WithLink, res) => {
  const link = req.shareLink!;
  const file = await prisma.attachment.findUnique({ where: { id: req.params.attachmentId! } });
  // Only files on the shared RFI.
  if (!file || link.entityType !== "rfi" || file.rfiId !== link.entityId) return res.status(404).json({ error: "Not found" });
  const filePath = attachmentFilePath(file.projectId, file.storedFilename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: "Not found" });
  res.download(filePath, file.originalName);
});

router.post("/:token/respond", respondLimiter, resolveLink, upload.array("files", MAX_RESPONSE_FILES), async (req: WithLink, res) => {
  const link = req.shareLink!;
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const message = typeof req.body.message === "string" ? req.body.message.trim().slice(0, 10000) : "";
  const markDone = req.body.markDone === "true";
  if (!message && files.length === 0) return res.status(400).json({ error: "Write a response or attach a file." });

  const project = await prisma.project.findUnique({ where: { id: link.projectId }, select: { id: true, name: true, projectManagerId: true } });
  if (!project) return res.status(410).json({ error: "This record is no longer available." });
  const author = `${link.recipientName} (via share link)`;

  let label = "";
  let changed = "";
  if (link.entityType === "rfi") {
    const rfi = await prisma.rfi.findUnique({ where: { id: link.entityId } });
    if (!rfi) return res.status(410).json({ error: "This record is no longer available." });
    label = `${rfi.rfiNumber}: ${rfi.subject}`;
    if (markDone && rfi.status === "OPEN" && message) {
      await prisma.rfi.update({ where: { id: rfi.id }, data: { response: rfi.response ? `${rfi.response}\n\n${message}` : message, status: "ANSWERED", dateAnswered: new Date() } });
      changed = " and marked it answered";
    }
  } else {
    const defect = await prisma.defectItem.findUnique({ where: { id: link.entityId } });
    if (!defect) return res.status(410).json({ error: "This record is no longer available." });
    label = defect.title;
    if (markDone && (defect.status === "OPEN" || defect.status === "DISPUTED")) {
      await prisma.defectItem.update({ where: { id: defect.id }, data: { status: "RECTIFIED" } });
      changed = " and marked it rectified";
    }
  }

  const saved = [];
  for (const f of files) {
    saved.push(
      await prisma.attachment.create({
        data: {
          projectId: project.id,
          storedFilename: f.filename,
          originalName: link.entityType === "defect" ? `${label.slice(0, 60)} - ${f.originalname}` : f.originalname,
          mimeType: f.mimetype,
          size: f.size,
          rfiId: link.entityType === "rfi" ? link.entityId : null,
          uploadedByName: author,
        },
      })
    );
  }

  // The response shows in the record's comments, and notifies the project
  // manager and whoever made the link.
  const notify = Array.from(new Set([project.projectManagerId, link.createdById].filter((x): x is string => !!x)));
  const body = [message, saved.length ? `Attached: ${saved.map((s) => s.originalName).join(", ")}` : "", changed ? `(Marked ${link.entityType === "rfi" ? "answered" : "rectified"}.)` : ""]
    .filter(Boolean)
    .join("\n\n");
  await prisma.comment.create({
    data: { projectId: project.id, entityType: link.entityType, entityId: link.entityId, entityLabel: label.slice(0, 200), body, authorName: author, mentionIds: notify },
  });
  await prisma.shareLink.update({ where: { id: link.id }, data: { responseCount: { increment: 1 }, lastUsedAt: new Date() } });
  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: null,
    userName: author,
    action: `responded to ${link.entityType === "rfi" ? "RFI" : "defect"} "${label}"${saved.length ? ` with ${saved.length} file${saved.length === 1 ? "" : "s"}` : ""}${changed}`,
  });
  res.status(201).json({ ok: true, files: saved.length, marked: !!changed });
});

export default router;
