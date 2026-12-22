import { handle } from "./api";

export interface RecycledItem {
  id: string;
  kind: string;
  label: string;
  projectId: string | null;
  projectName: string | null;
  deletedByName: string;
  deletedAt: string;
  goesOn: string;
  projectDeleted: boolean;
}

export const getRecycleBin = () =>
  fetch("/api/recycle-bin").then((r) => handle<{ keepDays: number; items: RecycledItem[] }>(r));

// By its id in the bin or, for Undo, by the deleted record's own id.
export const restoreDeleted = (id: string) =>
  fetch(`/api/recycle-bin/${id}/restore`, { method: "POST" }).then((r) => handle<{ projectId: string | null }>(r));

export const deleteForGood = (id: string) => fetch(`/api/recycle-bin/${id}`, { method: "DELETE" }).then((r) => handle<void>(r));
