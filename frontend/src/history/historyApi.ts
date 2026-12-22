import { saveEdit } from "../editClash";
// The project History tab's data: the timeline feed and the amendments list
// (backend/src/routes/projectHistory.ts).

export type TimelineLane =
  | "project"
  | "milestones"
  | "contracts"
  | "changes"
  | "site"
  | "documents"
  | "procurement"
  | "activity";

export interface TimelineEvent {
  id: string;
  date: string;
  lane: TimelineLane;
  title: string;
  detail?: string | null;
  tab?: string;
  planned?: boolean;
}

export type AmendmentCategory = "BUDGET" | "CONTRACT" | "SCHEDULE" | "SCOPE" | "PEOPLE" | "STATUS" | "OTHER";

export interface AmendmentRow {
  id: string;
  source: "manual" | "recorded" | "variation" | "eot";
  category: AmendmentCategory;
  date: string;
  title: string;
  previousValue: string | null;
  newValue: string | null;
  reason: string | null;
  approvalRef: string | null;
  by: string;
  money?: boolean;
  isDate?: boolean;
}

export interface AmendmentInput {
  category: AmendmentCategory;
  title: string;
  effectiveDate: string;
  previousValue: string | null;
  newValue: string | null;
  reason: string | null;
  approvalRef: string | null;
}

async function handle<T>(res: Response): Promise<T> {
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || `Request failed: ${res.status}`);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const getTimeline = (projectId: string) =>
  fetch(`/api/projects/${projectId}/history/timeline`).then((r) => handle<TimelineEvent[]>(r));

export const getAmendments = (projectId: string) =>
  fetch(`/api/projects/${projectId}/history/amendments`).then((r) => handle<AmendmentRow[]>(r));

export const createAmendment = (projectId: string, data: AmendmentInput) =>
  fetch(`/api/projects/${projectId}/history/amendments`, json("POST", data)).then((r) => handle(r));

export const updateAmendment = (id: string, data: AmendmentInput, was: object) =>
  saveEdit(`/api/amendments/${id}`, data, was);

export const deleteAmendment = (id: string) =>
  fetch(`/api/amendments/${id}`, { method: "DELETE" }).then((r) => handle<void>(r));
