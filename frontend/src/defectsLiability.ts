import { Project } from "./types";

// The defects liability period (DLP): the months after actual completion in
// which the contractor must fix defects. A project sets its own length, or
// gets the standard 12 months.
export const DEFAULT_DLP_MONTHS = 12;

export function dlpMonths(project: Pick<Project, "defectsLiabilityMonths">): number {
  const m = project.defectsLiabilityMonths;
  return typeof m === "number" && Number.isFinite(m) && m >= 0 ? m : DEFAULT_DLP_MONTHS;
}

// Adds whole calendar months, keeping the day where it exists (31 Jan + 1
// month = 28/29 Feb).
export function addMonths(date: Date, months: number): Date {
  const d = new Date(date.getTime());
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, lastDay));
  return d;
}

export interface DefectsLiability {
  months: number;
  start: Date;
  end: Date;
  // Share of the period gone, 0–100.
  pct: number;
  ended: boolean;
}

// The project's DLP once it has an actual completion date; null before then.
export function defectsLiability(
  project: Pick<Project, "actualCompletionDate" | "defectsLiabilityMonths">,
  now: number = Date.now()
): DefectsLiability | null {
  if (!project.actualCompletionDate) return null;
  const months = dlpMonths(project);
  const start = new Date(project.actualCompletionDate);
  const end = addMonths(start, months);
  const span = end.getTime() - start.getTime();
  const pct = span <= 0 ? 100 : Math.round(((now - start.getTime()) / span) * 100);
  return { months, start, end, pct: Math.min(100, Math.max(0, pct)), ended: now >= end.getTime() };
}
