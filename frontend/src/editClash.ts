import { handle } from "./api";

// Saving an edit when someone else may have changed the record meanwhile
// (backend/src/editClash.ts). The form's starting values go along with the
// save; if both people changed the same field, ask whose to keep.

export interface Clash {
  by: string | null;
  fields: { field: string; label: string; theirs: unknown; mine: unknown }[];
}
export type ClashChoice = "mine" | "theirs" | null;

let ask: ((clash: Clash) => Promise<ClashChoice>) | null = null;
// Set by EditClashDialog, mounted once at the app root.
export function setClashAsker(fn: typeof ask) {
  ask = fn;
}

export async function saveEdit<T>(url: string, data: object, was?: object): Promise<T> {
  const start = was as Record<string, unknown> | undefined;
  const _was = start && Object.fromEntries(Object.keys(data).filter((k) => start[k] !== undefined).map((k) => [k, start[k]]));
  const put = (choice?: ClashChoice) =>
    fetch(url, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...data, ...(_was ? { _was } : {}), ...(choice ? { _clash: choice } : {}) }),
    });
  const res = await put();
  if (res.status === 409 && ask) {
    const clash = (await res.clone().json().catch(() => ({}))).clash as Clash | undefined;
    if (clash) {
      const choice = await ask(clash);
      if (!choice) throw new Error("Not saved. Someone else changed this while you had it open.");
      return handle(await put(choice));
    }
  }
  return handle(res);
}
