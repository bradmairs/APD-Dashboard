export interface ShareLinkView {
  id: string;
  recipientName: string;
  recipientEmail: string | null;
  expiresAt: string;
  revokedAt: string | null;
  revokedByName: string | null;
  lastUsedAt: string | null;
  responseCount: number;
  createdByName: string;
  createdAt: string;
  state: "active" | "expired" | "revoked";
}

export async function handle<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}

export const listShareLinks = (entityType: string, entityId: string) =>
  fetch(`/api/share-links?entityType=${entityType}&entityId=${encodeURIComponent(entityId)}`).then((r) => handle<ShareLinkView[]>(r));

export const createShareLink = (data: { entityType: string; entityId: string; recipientName: string; recipientEmail?: string; days: number }) =>
  fetch("/api/share-links", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) }).then((r) =>
    handle<ShareLinkView & { token: string; url: string | null }>(r)
  );

export const revokeShareLink = (id: string) => fetch(`/api/share-links/${id}`, { method: "DELETE" }).then((r) => handle<void>(r));

// What a contractor sees, by share link or in the contractor portal.
export interface SharedRecord {
  kind: "rfi" | "defect";
  projectName: string;
  contact: string | null;
  title: string;
  fields: [string, string][];
  canMarkDone: boolean;
  doneLabel: string;
  files: { id: string; originalName: string; size: number }[];
  responses: { body: string; authorName: string; createdAt: string }[];
}
export interface SharedLinkRecord extends SharedRecord {
  recipientName: string;
  expiresAt: string;
}
export const getSharedRecord = (token: string) => fetch(`/api/share/${token}`).then((r) => handle<SharedLinkRecord>(r));
export const respondToShared = (token: string, form: FormData) =>
  fetch(`/api/share/${token}/respond`, { method: "POST", body: form }).then((r) => handle<{ ok: boolean; files: number; marked: boolean }>(r));
