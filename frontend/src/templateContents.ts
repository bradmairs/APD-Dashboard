import type { TaskTemplate } from "./types";

// "Adds 4 tasks, 3 milestones."
export function templateContents(t: TaskTemplate | undefined): string {
  if (!t) return "";
  const count = (n: number | undefined, one: string) => (n ? [`${n} ${one}${n === 1 ? "" : "s"}`] : []);
  return `Adds ${[...count(t.items.length, "task"), ...count(t.milestones?.length, "milestone"), ...count(t.checklist?.length, "checklist item")].join(", ")}.`;
}
