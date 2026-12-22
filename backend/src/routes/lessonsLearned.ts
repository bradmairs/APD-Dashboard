import { recycle } from "../recycleBin";
import { extraFields } from "../governance/extraFields";
import { Request, Response, Router } from "express";
import { LessonType } from "@prisma/client";
import { prisma } from "../prisma";
import { describeLessonLearnedUpdate, logActivity } from "../activityLog";

const LESSON_TYPES = ["POSITIVE", "NEGATIVE"];

const projectLessonsLearnedRouter = Router({ mergeParams: true });

type ProjectParams = { id: string };

projectLessonsLearnedRouter.get(
  "/",
  async (req: Request<ProjectParams>, res: Response) => {
    const lessons = await prisma.lessonLearned.findMany({
      where: { projectId: req.params.id },
      orderBy: { createdAt: "desc" },
    });
    res.json(lessons);
  }
);

// Creates a lesson on a project, or a general one when project is null.
async function createLesson(
  req: Request,
  res: Response,
  project: { id: string; name: string } | null
) {
  const { type, title, category, description, recommendation } = req.body as Record<
    string,
    unknown
  >;

  if (typeof title !== "string" || !title.trim()) {
    return res.status(400).json({ error: "Title is required" });
  }
  if (type !== undefined && !LESSON_TYPES.includes(type as string)) {
    return res.status(400).json({ error: "type must be POSITIVE or NEGATIVE" });
  }

  const lesson = await prisma.lessonLearned.create({
    data: {
      ...extraFields("lesson", req.body as Record<string, unknown>),
      projectId: project?.id ?? null,
      type: (type as LessonType) ?? "POSITIVE",
      title: title.trim(),
      category: (category as string) || null,
      description: (description as string) || null,
      recommendation: (recommendation as string) || null,
      createdById: req.user!.sub,
      createdByName: req.user!.name,
    },
    include: LESSON_INCLUDE,
  });

  await logActivity({
    projectId: project?.id ?? null,
    projectName: project?.name ?? "General",
    userId: req.user!.sub,
    userName: req.user!.name,
    action: project
      ? `logged a lesson learned "${lesson.title}"`
      : `logged a general lesson learned "${lesson.title}"`,
  });

  res.status(201).json(lesson);
}

// What the portfolio page shows and filters on for each lesson.
const LESSON_INCLUDE = {
  project: {
    select: { id: true, name: true, assetType: true, projectManager: true, status: true },
  },
} as const;

projectLessonsLearnedRouter.post(
  "/",
  async (req: Request<ProjectParams>, res: Response) => {
    const project = await prisma.project.findUnique({ where: { id: req.params.id } });
    if (!project) return res.status(404).json({ error: "Project not found" });
    return createLesson(req, res, project);
  }
);

export const lessonsLearnedRouter = Router();

// Every lesson across every project, for the portfolio-wide Lessons
// Learned browse page — avoids one request per project.
lessonsLearnedRouter.get("/", async (_req, res) => {
  const lessons = await prisma.lessonLearned.findMany({
    orderBy: { createdAt: "desc" },
    include: LESSON_INCLUDE,
  });
  res.json(lessons);
});

// A lesson from the portfolio page: general (no project) unless a
// projectId is given.
lessonsLearnedRouter.post("/", async (req, res) => {
  const projectId = (req.body as { projectId?: unknown }).projectId;
  if (typeof projectId === "string" && projectId) {
    const project = await prisma.project.findUnique({ where: { id: projectId } });
    if (!project) return res.status(404).json({ error: "Project not found" });
    return createLesson(req, res, project);
  }
  return createLesson(req, res, null);
});

lessonsLearnedRouter.put("/:id", async (req, res) => {
  const before = await prisma.lessonLearned.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!before) return res.status(404).json({ error: "Lesson not found" });

  const { type, title, category, description, recommendation } = req.body as Record<
    string,
    unknown
  >;

  const data: Record<string, unknown> = {};

  if (type !== undefined) {
    if (!LESSON_TYPES.includes(type as string)) {
      return res.status(400).json({ error: "type must be POSITIVE or NEGATIVE" });
    }
    data.type = type;
  }
  if (title !== undefined) {
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ error: "Title is required" });
    }
    data.title = title.trim();
  }
  if (category !== undefined) data.category = category || null;
  if (description !== undefined) data.description = description || null;
  if (recommendation !== undefined) data.recommendation = recommendation || null;
  const { projectId } = req.body as { projectId?: unknown };
  if (projectId !== undefined) {
    if (projectId === null || projectId === "") data.projectId = null;
    else if (typeof projectId === "string") {
      const exists = await prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
      if (!exists) return res.status(404).json({ error: "Project not found" });
      data.projectId = projectId;
    }
  }

  try {
    const lesson = await prisma.lessonLearned.update({
      where: { id: req.params.id },
      data: { ...data, ...extraFields("lesson", req.body as Record<string, unknown>) },
      include: LESSON_INCLUDE,
    });
    await logActivity({
      projectId: before.project?.id ?? null,
      projectName: before.project?.name ?? "General",
      userId: req.user!.sub,
      userName: req.user!.name,
      action: describeLessonLearnedUpdate(before, data),
    });
    res.json(lesson);
  } catch (err) {
    res.status(400).json({ error: "Unable to update lesson" });
  }
});

lessonsLearnedRouter.delete("/:id", async (req, res) => {
  const lesson = await prisma.lessonLearned.findUnique({
    where: { id: req.params.id },
    include: { project: { select: { id: true, name: true } } },
  });
  if (!lesson) return res.status(404).json({ error: "Lesson not found" });

  await logActivity({
    projectId: lesson.project?.id ?? null,
    projectName: lesson.project?.name ?? "General",
    userId: req.user!.sub,
    userName: req.user!.name,
    action: `deleted lesson learned "${lesson.title}"`,
  });
  await recycle("lessonLearned", req.params.id, req.user!);
  res.status(204).send();
});

export default projectLessonsLearnedRouter;
