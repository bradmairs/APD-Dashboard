import { clearBatchCache } from "../batch";

export interface DemoDataState {
  on: boolean;
  version: string | null;
  changedAt: string | null;
  changedBy: string | null;
  counts: { projects: number; users: number; suggestions: number; links: number; templates: number; lessons: number };
  demoPassword: string;
  lockPassword: string;
}

async function handle<T>(res: Response): Promise<T> {
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

export const getDemoData = () => fetch("/api/admin/settings/demo-data").then((r) => handle<DemoDataState>(r));

export async function setDemoData(change: { on: boolean } | { reset: true }) {
  const state = await fetch("/api/admin/settings/demo-data", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(change),
  }).then((r) => handle<DemoDataState>(r));
  // Every page's cached data is now out of date.
  clearBatchCache();
  window.dispatchEvent(new Event(DEMO_CHANGED_EVENT));
  return state;
}

export const DEMO_CHANGED_EVENT = "apd:demo-changed";

let statusPromise: Promise<{ on: boolean; projects: number }> | null = null;
export function getDemoStatus(fresh = false) {
  if (fresh || !statusPromise) {
    statusPromise = fetch("/api/demo-status")
      .then((r) => handle<{ on: boolean; projects: number }>(r))
      .catch(() => ({ on: false, projects: 0 }));
  }
  return statusPromise;
}
