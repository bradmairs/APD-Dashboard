import { NextFunction, Request, Response, Router } from "express";
import rateLimit from "express-rate-limit";
import { ShareLink } from "@prisma/client";
import { prisma } from "../prisma";
import { upload } from "../upload";
import { saveResponse, sendSharedFile, sharedRecord } from "../sharedRecords";
import { MAX_RESPONSE_FILES, hashShareToken, looksLikeToken, shareLinkState } from "../shareLinks";

// What a contractor's share link reaches, without signing in (5.3). Mounted
// at /api/share, outside requireAuth. A link opens exactly one RFI or
// defect: it can read a short summary of it (never budgets, risks or other
// records), download the files on it, and send one or more responses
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

const VIA = "(via share link)";

router.get("/:token", resolveLink, async (req: WithLink, res) => {
  const link = req.shareLink!;
  const record = await sharedRecord(link, VIA);
  if (!record) return res.status(410).json({ error: "This record is no longer available." });
  await prisma.shareLink.update({ where: { id: link.id }, data: { lastUsedAt: new Date() } });
  res.set("Cache-Control", "no-store");
  res.json({ ...record, recipientName: link.recipientName, expiresAt: link.expiresAt });
});

router.get("/:token/files/:attachmentId", resolveLink, (req: WithLink, res) => sendSharedFile(req.shareLink!, req.params.attachmentId!, res));

router.post("/:token/respond", respondLimiter, resolveLink, upload.array("files", MAX_RESPONSE_FILES), async (req: WithLink, res) => {
  const link = req.shareLink!;
  if (await saveResponse(link, `${link.recipientName} ${VIA}`, [link.createdById], req, res)) {
    await prisma.shareLink.update({ where: { id: link.id }, data: { responseCount: { increment: 1 }, lastUsedAt: new Date() } });
  }
});

export default router;
