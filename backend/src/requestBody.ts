import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";

// The fields a request may set. A body is never handed to Prisma as it
// arrived: Prisma accepts nested writes, so { createdBy: { update: … } } on a
// project could change that person's account (their role, their password).
export const PROJECT_FIELDS = [
  "name", "description", "assetType", "status", "projectNumber", "bpRefNo",
  "projectManager", "projectManagerId", "projectDirector", "projectSponsor",
  "location", "contractor", "consultant", "trimFolder", "budget",
  "latestApprovedBudget", "contingency", "contractValue", "startDate",
  "targetCompletionDate", "actualCompletionDate", "defectsLiabilityMonths",
] as const;

export const TASK_FIELDS = ["title", "description", "status", "dueDate", "recurrence", "meetingMinutesId"] as const;

// Only the named fields, and only plain values: an object or list is dropped.
export function pickFields(body: unknown, fields: readonly string[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!body || typeof body !== "object") return out;
  for (const f of fields) {
    const v = (body as Record<string, unknown>)[f];
    if (v !== undefined && (v === null || typeof v !== "object")) out[f] = v;
  }
  return out;
}

export const hasText = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;

export type ProjectData = Prisma.ProjectUncheckedCreateInput;
export type TaskData = Prisma.TaskUncheckedCreateInput;

const DATE = /^([+-]?\d{4,6})-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/;

// The first date in a form whose year can't be meant: "0202" or "20266",
// typed for 2026. Nothing in the app is before 1900.
export function findImpossibleDate(body: unknown): string | null {
  if (!body || typeof body !== "object") return null;
  for (const v of Object.values(body as Record<string, unknown>)) {
    const m = typeof v === "string" ? DATE.exec(v) : null;
    if (m && (Number(m[1]) < 1900 || Number(m[1]) > 2200)) return m[1];
  }
  return null;
}

export function rejectImpossibleDates(req: Request, res: Response, next: NextFunction) {
  const year = findImpossibleDate(req.body);
  if (year !== null) return res.status(400).json({ error: `Check the dates: ${Number(year)} isn't a likely year.` });
  next();
}
