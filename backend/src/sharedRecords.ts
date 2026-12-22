import fs from "fs";
import { Request, Response } from "express";
import { prisma } from "./prisma";
import { logActivity } from "./activityLog";
import { attachmentFilePath } from "./upload";

// An RFI or defect as someone outside GVW may see it, and their responses.
// Used by share links (publicShare.ts) and the contractor portal
// (contractorPortal.ts), which first check that it's theirs to see.
export interface SharedTarget {
  entityType: string; // rfi | defect
  entityId: string;
  projectId: string;
}

const day = (d: Date | null) => d && d.toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// `via` is how the responses they may read back were signed, e.g.
// "(via share link)". Internal comments never show.
export async function sharedRecord(target: SharedTarget, via: string) {
  const { entityType, entityId } = target;
  const [project, responses, files] = await Promise.all([
    prisma.project.findUnique({ where: { id: target.projectId }, select: { name: true, projectManager: true } }),
    prisma.comment.findMany({
      where: { entityType, entityId, authorId: null, authorName: { endsWith: via } },
      orderBy: { createdAt: "asc" },
      select: { body: true, authorName: true, createdAt: true },
    }),
    prisma.attachment.findMany({
      where: entityType === "rfi" ? { rfiId: entityId } : { defectId: entityId },
      select: { id: true, originalName: true, size: true, createdAt: true },
      orderBy: { createdAt: "asc" },
    }),
  ]);
  const shared = {
    projectName: project?.name ?? "",
    contact: project?.projectManager ?? null,
    files,
    responses: responses.map((r) => ({ ...r, authorName: r.authorName.slice(0, -via.length).trim() })),
  };
  const filled = (fields: (string | null | undefined)[][]) => fields.filter(([, v]) => v) as [string, string][];
  if (entityType === "rfi") {
    const r = await prisma.rfi.findUnique({ where: { id: entityId } });
    if (!r) return null;
    return {
      ...shared,
      kind: "rfi" as const,
      title: `${r.rfiNumber}: ${r.subject}`,
      fields: filled([
        ["Question", r.question],
        ["Raised", day(r.dateRaised)],
        ["Response needed by", day(r.dateRequired)],
        ["Status", r.status === "OPEN" ? "Open" : r.status === "ANSWERED" ? "Answered" : "Closed"],
        ["Response on record", r.response],
      ]),
      canMarkDone: r.status === "OPEN",
      doneLabel: "This answers the RFI",
    };
  }
  const d = await prisma.defectItem.findUnique({ where: { id: entityId } });
  if (!d) return null;
  return {
    ...shared,
    kind: "defect" as const,
    title: d.title,
    fields: filled([
      ["Description", d.description],
      ["Location", d.location],
      ["Raised", day(d.dateRaised)],
      ["Due", day(d.dueDate)],
      ["Status", DEFECT_STATUS[d.status] ?? d.status],
    ]),
    canMarkDone: d.status === "OPEN" || d.status === "DISPUTED",
    doneLabel: "The defect has been rectified",
  };
}

export const DEFECT_STATUS: Record<string, string> = { OPEN: "Open", RECTIFIED: "Rectified (awaiting GVW check)", VERIFIED: "Verified and closed", DISPUTED: "Disputed" };

// Only files on the record itself.
export async function sendSharedFile(target: SharedTarget, attachmentId: string, res: Response) {
  const file = await prisma.attachment.findUnique({ where: { id: attachmentId } });
  if (!file || (target.entityType === "rfi" ? file.rfiId : file.defectId) !== target.entityId) return res.status(404).json({ error: "Not found" });
  const filePath = attachmentFilePath(file.projectId, file.storedFilename);
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: "Not found" });
  res.download(filePath, file.originalName);
}

// Saves a response (message, files, "mark as done") as a comment on the
// record, which notifies the project manager and anyone in `notify`.
// Answers the request itself; true when it was saved.
export async function saveResponse(target: SharedTarget, author: string, notify: (string | null)[], req: Request<any>, res: Response): Promise<boolean> {
  const isRfi = target.entityType === "rfi";
  const files = (req.files as Express.Multer.File[] | undefined) ?? [];
  const refuse = (status: number, error: string) => {
    for (const f of files) fs.unlink(f.path, () => {});
    res.status(status).json({ error });
    return false;
  };
  const message = typeof req.body.message === "string" ? req.body.message.trim().slice(0, 10000) : "";
  const markDone = req.body.markDone === "true";
  if (!message && files.length === 0) return refuse(400, "Write a response or attach a file.");
  if (isRfi && markDone && !message) return refuse(400, "Write your answer to mark the RFI answered.");

  const gone = "This record is no longer available.";
  const project = await prisma.project.findUnique({ where: { id: target.projectId }, select: { id: true, name: true, projectManagerId: true } });
  if (!project) return refuse(410, gone);

  let label = "";
  let changed = "";
  if (isRfi) {
    const rfi = await prisma.rfi.findUnique({ where: { id: target.entityId } });
    if (!rfi) return refuse(410, gone);
    label = `${rfi.rfiNumber}: ${rfi.subject}`;
    if (markDone && rfi.status === "OPEN") {
      await prisma.rfi.update({ where: { id: rfi.id }, data: { response: rfi.response ? `${rfi.response}\n\n${message}` : message, status: "ANSWERED", dateAnswered: new Date() } });
      changed = " and marked it answered";
    }
  } else {
    const defect = await prisma.defectItem.findUnique({ where: { id: target.entityId } });
    if (!defect) return refuse(410, gone);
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
          originalName: f.originalname,
          mimeType: f.mimetype,
          size: f.size,
          rfiId: isRfi ? target.entityId : null,
          defectId: isRfi ? null : target.entityId,
          uploadedByName: author,
        },
      })
    );
  }

  const mentionIds = Array.from(new Set([project.projectManagerId, ...notify].filter((x): x is string => !!x)));
  const body = [message, saved.length ? `Attached: ${saved.map((s) => s.originalName).join(", ")}` : "", changed ? `(Marked ${isRfi ? "answered" : "rectified"}.)` : ""]
    .filter(Boolean)
    .join("\n\n");
  await prisma.comment.create({
    data: { projectId: project.id, entityType: target.entityType, entityId: target.entityId, entityLabel: label.slice(0, 200), body, authorName: author, mentionIds },
  });
  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: null,
    userName: author,
    action: `responded to ${isRfi ? "RFI" : "defect"} "${label}"${saved.length ? ` with ${saved.length} file${saved.length === 1 ? "" : "s"}` : ""}${changed}`,
  });
  res.status(201).json({ ok: true, files: saved.length, marked: !!changed });
  return true;
}
