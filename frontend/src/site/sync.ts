import { getItem, getItems, removeItem, saveItem, SiteItem } from "./store";

// Sends what Site mode has waiting, oldest first: the record, then its photos
// one at a time. Each carries an id made on the phone, so if the signal drops
// before the answer arrives, sending it again can't make a second copy.

// "offline": no signal, or the server is down or busy; try again later.
export type SyncResult = "done" | "offline" | "signedOut";

class Refused extends Error {}
class NotNow extends Error {
  constructor(public result: SyncResult) {
    super(result);
  }
}

async function send(url: string, init: RequestInit): Promise<void> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, method: "POST" });
  } catch {
    throw new NotNow("offline");
  }
  // A Wi-Fi sign-in page can answer in the server's place.
  const json = res.headers.get("content-type")?.includes("application/json");
  if (res.ok && json) return;
  if (res.status === 401) throw new NotNow("signedOut");
  if (res.ok || !json || res.status >= 500 || res.status === 429 || res.status === 408) throw new NotNow("offline");
  const body = await res.json().catch(() => ({}));
  throw new Refused(typeof body.error === "string" ? body.error : "The server didn't accept it.");
}

const day = (value: string) => (value ? new Date(value).toISOString() : null);

function recordOf(item: SiteItem): [string, unknown] {
  const f = item.fields;
  const base = `/api/projects/${encodeURIComponent(item.projectId)}`;
  return item.kind === "visit"
    ? [`${base}/site-visits`, { id: item.id, visitDate: day(f.date), location: f.location, notes: f.purpose, discussionNotes: f.notes, outcomesAndActions: f.outcomes }]
    : [`${base}/defects`, {
        id: item.id, title: f.title, description: f.description, location: f.location, category: f.category,
        assignedTo: f.assignedTo, dueDate: day(f.dueDate ?? ""), dateRaised: day(f.date),
      }];
}

async function sendItem(start: SiteItem) {
  let item = start;
  if (!item.recordSent) {
    const [url, body] = recordOf(item);
    await send(url, { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    item = { ...item, recordSent: true };
    await saveItem(item);
  }
  for (const photo of item.photos) {
    if (!photo.bytes) continue;
    const form = new FormData();
    form.append("id", photo.id);
    if (item.kind === "defect") form.append("defectId", item.id);
    form.append(item.kind === "visit" ? "photos" : "file", new File([photo.bytes], photo.name, { type: photo.type }));
    await send(item.kind === "visit" ? `/api/site-visits/${item.id}/photos` : `/api/projects/${encodeURIComponent(item.projectId)}/attachments`, { body: form });
    item = { ...item, photos: item.photos.map((p) => (p.id === photo.id ? { ...p, bytes: null } : p)) };
    await saveItem(item);
  }
  await removeItem(item.id);
}

async function sendAll(userId: string): Promise<SyncResult> {
  for (const { id } of (await getItems(userId)).filter((i) => i.state === "waiting" && !i.error)) {
    const item = await getItem(id); // deleted or changed since?
    if (!item || item.state !== "waiting") continue;
    try {
      await sendItem(item);
    } catch (err) {
      if (err instanceof NotNow) return err.result;
      const now = await getItem(id);
      if (now) await saveItem({ ...now, error: err instanceof Error ? err.message : "It couldn't be sent." });
    }
  }
  return "done";
}

// One at a time, also across tabs where the browser can do that.
let queue: Promise<unknown> = Promise.resolve();
function alone<T>(act: () => Promise<T>): Promise<T> {
  const turn = queue.then(async () => (navigator.locks ? await navigator.locks.request("apd-site", act) : act()));
  queue = turn.catch(() => undefined);
  return turn;
}

let sending: Promise<SyncResult> | null = null;
export function sync(userId: string): Promise<SyncResult> {
  sending ??= alone(() => sendAll(userId)).finally(() => {
    sending = null;
  });
  return sending;
}

// Takes an item out of the queue to change it, unless it has just been sent.
export const takeBack = (id: string) =>
  alone(async () => {
    const item = await getItem(id);
    if (!item) return null;
    const draft: SiteItem = { ...item, state: "draft" };
    await saveItem(draft);
    return draft;
  });
