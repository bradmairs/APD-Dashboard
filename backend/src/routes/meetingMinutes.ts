import { recycle } from "../recycleBin";
import { Request, Response, Router } from "express";
import { ImportItem, addMinutesActions, parseImportItem, previewMinutesActions } from "../minutesActionImport";
import { Reading, findReading, startReading, waitForReading } from "../minutesFiles";
import { canReadMinutes, readMinutes, typedHtml } from "../minutesReader";
import { prisma } from "../prisma";
import { describeMeetingMinutesUpdate, logActivity } from "../activityLog";
import { attachmentFilePath, minutesUpload } from "../upload";

function parseDate(value: unknown): Date | null | undefined {
  if (value === undefined) return undefined;
  return value ? new Date(value as string) : null;
}

function parseRequiredDate(value: unknown): Date | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

const projectMeetingMinutesRouter = Router({ mergeParams: true });

type ProjectParams = { id: string };

projectMeetingMinutesRouter.get("/", async (req: Request<ProjectParams>, res: Response) => {
  const meetings = await prisma.meetingMinutes.findMany({
    where: { projectId: req.params.id },
    orderBy: { meetingDate: "desc" },
  });
  res.json(meetings);
});

projectMeetingMinutesRouter.post("/", async (req: Request<ProjectParams>, res: Response) => {
  const project = await prisma.project.findUnique({ where: { id: req.params.id } });
  if (!project) return res.status(404).json({ error: "Project not found" });

  const { title, meetingDate, meetingType, location, attendees, summary, nextMeetingDate, notes } =
    req.body as Record<string, unknown>;

  const parsedMeetingDate = parseRequiredDate(meetingDate);
  if (!parsedMeetingDate) {
    return res.status(400).json({ error: "A valid meeting date is required" });
  }

  const meeting = await prisma.meetingMinutes.create({
    data: {
      projectId: req.params.id,
      title: typeof title === "string" && title.trim() ? title.trim() : null,
      meetingDate: parsedMeetingDate,
      meetingType: (meetingType as string) || null,
      location: (location as string) || null,
      attendees: (attendees as string) || null,
      summary: (summary as string) || null,
      nextMeetingDate: parseDate(nextMeetingDate) ?? null,
      notes: (notes as string) || null,
      recordedById: req.user!.sub,
      recordedByName: req.user!.name,
    },
  });

  await logActivity({
    projectId: project.id,
    projectName: project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: meeting.title
      ? `recorded meeting minutes "${meeting.title}"`
      : `recorded meeting minutes${meeting.meetingType ? ` for a ${meeting.meetingType}` : ""}`,
  });

  res.status(201).json(meeting);
});

// A scan can take a while: 202 says how far it is, and the form asks again below.
async function sendDocument(res: Response, reading: Reading, fileName: string) {
  const result = await waitForReading(reading);
  if (!("html" in result)) return void res.status(202).json(result);
  const { details, actions, decisions } = readMinutes(result.html, fileName);
  res.json({ details, actions: actions.length, decisions: decisions.length });
}

// What can be read from a minutes document (Word or PDF) before it's saved,
// to fill in the New Meeting form. Nothing is stored.
projectMeetingMinutesRouter.post("/read-document", minutesUpload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose a Word (.docx) or PDF file" });

projectMeetingMinutesRouter.get("/read-document/:key", async (req: Request<ProjectParams & { key: string }>, res: Response) => {
  const reading = findReading(req.params.key);
  if (!reading) return res.status(404).json({ error: "Couldn't finish reading this document. Choose it again to have another go." });
  try {
    await sendDocument(res, reading, typeof req.query.name === "string" ? req.query.name : "");
  } catch (err) {
    console.error("Reading a minutes document failed:", err);
    res.status(422).json({ error: "Couldn't read this document. You can still attach it and fill in the details yourself." });
  }
});
  try {
    await sendDocument(res, await startReading({ buffer: req.file.buffer }, req.file.originalname), req.file.originalname);
  } catch (err) {
    console.error("Reading a minutes document failed:", err);
    res.status(422).json({ error: "Couldn't read this document. You can still attach it and fill in the details yourself." });
  }
});

export const meetingMinutesRouter = Router();

// Reads the actions again from a file already attached to the meeting, or
// from its typed summary and notes, for the same review as a new upload.
meetingMinutesRouter.post("/:id/read-actions", async (req, res) => {
  const meeting = await prisma.meetingMinutes.findUnique({ where: { id: req.params.id } });
  if (!meeting) return res.status(404).json({ error: "Meeting minutes not found" });
  const { attachmentId } = req.body as { attachmentId?: unknown };
  try {
    if (typeof attachmentId === "string" && attachmentId) {
      const file = await prisma.attachment.findFirst({ where: { id: attachmentId, meetingMinutesId: meeting.id } });
      if (!file) return res.status(404).json({ error: "File not found on this meeting" });
      if (!canReadMinutes(file.originalName)) {
        return res.status(400).json({ error: "Actions can be read from Word (.docx) and PDF files" });
      }
      const result = await waitForReading(await startReading({ path: attachmentFilePath(file.projectId, file.storedFilename) }, file.originalName));
      if (!("html" in result)) return res.status(202).json(result);
      return res.json(await previewMinutesActions({ meetingId: meeting.id, fileName: file.originalName, html: result.html }));
    }
    const text = [meeting.summary, meeting.notes].filter(Boolean).join("\n\n");
    if (!text.trim()) return res.status(400).json({ error: "This meeting has no summary or notes yet" });
    res.json(await previewMinutesActions({ meetingId: meeting.id, fileName: "the meeting notes", html: typedHtml(text) }));
  } catch (err) {
    console.error("Reading actions from minutes failed:", err);
    res.status(422).json({ error: "Couldn't read actions from this document" });
  }
});

// Adds, updates and closes what was ticked in the review.
meetingMinutesRouter.post("/:id/import-actions", async (req, res) => {
  const { fileName, actions } = req.body as { fileName?: unknown; actions?: unknown };
  const parsed = Array.isArray(actions) && actions.length <= 200 ? actions.map(parseImportItem) : [null];
  if (parsed.some((a) => a === null)) {
    return res.status(400).json({ error: "actions must be a list of up to 200 actions, each with its wording" });
  }
  try {
    const result = await addMinutesActions({
      meetingId: req.params.id,
      fileName: typeof fileName === "string" && fileName.trim() ? fileName.trim().slice(0, 255) : "minutes",
      actions: parsed as ImportItem[],
      user: req.user!,
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "Couldn't add the actions" });
  }
});

meetingMinutesRouter.put("/:id", async (req, res) => {
  const before = await prisma.meetingMinutes.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!before) return res.status(404).json({ error: "Meeting minutes not found" });

  const { title, meetingDate, meetingType, location, attendees, summary, nextMeetingDate, notes } =
    req.body as Record<string, unknown>;

  const data: Record<string, unknown> = {};

  if (title !== undefined) data.title = typeof title === "string" && title.trim() ? title.trim() : null;
  const date = parseDate(meetingDate);
  if (date !== undefined) data.meetingDate = date ?? before.meetingDate;
  if (meetingType !== undefined) data.meetingType = meetingType || null;
  if (location !== undefined) data.location = location || null;
  if (attendees !== undefined) data.attendees = attendees || null;
  if (summary !== undefined) data.summary = summary || null;
  const nextDate = parseDate(nextMeetingDate);
  if (nextDate !== undefined) data.nextMeetingDate = nextDate;
  if (notes !== undefined) data.notes = notes || null;

  try {
    const meeting = await prisma.meetingMinutes.update({
      where: { id: req.params.id },
      data,
    });
    await logActivity({
      projectId: before.project.id,
      projectName: before.project.name,
      userId: req.user!.sub,
      userName: req.user!.name,
      action: describeMeetingMinutesUpdate(before),
    });
    res.json(meeting);
  } catch (err) {
    res.status(400).json({ error: "Unable to update meeting minutes" });
  }
});

meetingMinutesRouter.delete("/:id", async (req, res) => {
  const meeting = await prisma.meetingMinutes.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!meeting) return res.status(404).json({ error: "Meeting minutes not found" });

  await logActivity({
    projectId: meeting.project.id,
    projectName: meeting.project.name,
    userId: req.user!.sub,
    userName: req.user!.name,
    action: meeting.title
      ? `deleted meeting minutes "${meeting.title}"`
      : `deleted meeting minutes${meeting.meetingType ? ` for a ${meeting.meetingType}` : ""}`,
  });
  await recycle("meetingMinutes", meeting.id, req.user!);
  res.status(204).send();
});

export default projectMeetingMinutesRouter;
