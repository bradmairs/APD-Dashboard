import { recycle } from "../recycleBin";
import { Router } from "express";
import { prisma } from "../prisma";
import { attachmentFilePath } from "../upload";
import { sendPreview } from "../photoPreview";
import { logActivity } from "../activityLog";

const router = Router();

router.get("/:id/download", async (req, res) => {
  const attachment = await prisma.attachment.findUnique({ where: { id: req.params.id } });
  if (!attachment) return res.status(404).json({ error: "Attachment not found" });

  const filePath = attachmentFilePath(attachment.projectId, attachment.storedFilename);
  res.download(filePath, attachment.originalName, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ error: "File not found on disk" });
    }
  });
});

// The small copy of an attached picture.
router.get("/:id/preview", async (req, res) => {
  const attachment = await prisma.attachment.findUnique({ where: { id: req.params.id } });
  if (!attachment || !/\.(jpe?g|png|webp|gif)$/i.test(attachment.storedFilename)) {
    return res.status(404).json({ error: "Picture not found" });
  }
  await sendPreview(res, attachmentFilePath(attachment.projectId, attachment.storedFilename), attachment.mimeType);
});

router.delete("/:id", async (req, res) => {
  const attachment = await prisma.attachment.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!attachment) return res.status(404).json({ error: "Attachment not found" });

  await recycle("attachment", req.params.id, req.user!);

  await logActivity({
    projectId: attachment.project.id,
    projectName: attachment.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `deleted file "${attachment.originalName}"`,
  });

  res.status(204).send();
});

export default router;
