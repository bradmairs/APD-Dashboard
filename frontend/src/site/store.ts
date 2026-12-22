// What Site mode keeps on the phone until it reaches the server: visits and
// defects with their photos, in IndexedDB (which holds photos, and survives
// closing the browser). Everything typed is saved here as it's typed.

export interface SitePhoto {
  id: string; // becomes the photo's id on the server, so it can't be sent twice
  name: string;
  type: string;
  size: number;
  // The original file, with its GPS position and time. Kept as bytes: some
  // phones lose track of a kept File. Dropped once sent.
  bytes: ArrayBuffer | null;
}

export interface SiteItem {
  id: string; // becomes the record's id on the server
  userId: string;
  kind: "visit" | "defect";
  // draft: still being filled in. waiting: ready to send.
  state: "draft" | "waiting";
  projectId: string;
  projectName: string;
  fields: Record<string, string>;
  photos: SitePhoto[];
  createdAt: string;
  recordSent: boolean;
  // Why the server refused it, if it did. Signal problems don't count.
  error: string | null;
}

// randomUUID needs HTTPS; this doesn't.
export function newId(): string {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("apd-site", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("items", { keyPath: "id" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("items", mode);
      const req = act(tx.objectStore("items"));
      // Done only once it's really on the phone.
      tx.oncomplete = () => resolve(req.result);
      tx.onabort = tx.onerror = () =>
        reject(tx.error?.name === "QuotaExceededError" ? new Error("This phone is out of space, so that wasn't saved. Free some up, or send what's waiting first.") : tx.error);
    });
  } finally {
    db.close();
  }
}

const WAITING = "apd.site.waiting";
const changed = () => window.dispatchEvent(new Event("apd-site"));

export async function saveItem(item: SiteItem) {
  await run("readwrite", (s) => s.put(item));
  if (item.state === "waiting") remember(WAITING, "1");
  changed();
}

export async function removeItem(id: string) {
  await run("readwrite", (s) => s.delete(id));
  const left = await run<SiteItem[]>("readonly", (s) => s.getAll());
  if (!left.some((i) => i.state === "waiting")) remember(WAITING, null);
  changed();
}

export const getItem = (id: string) => run<SiteItem | undefined>("readonly", (s) => s.get(id));

export async function getItems(userId: string): Promise<SiteItem[]> {
  const all = await run<SiteItem[]>("readonly", (s) => s.getAll());
  return all.filter((i) => i.userId === userId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function onItemsChange(listener: () => void): () => void {
  window.addEventListener("apd-site", listener);
  return () => window.removeEventListener("apd-site", listener);
}

// A cheap check, so the rest of the dashboard doesn't open the database.
export const anythingWaiting = () => recall(WAITING) !== null;

// ---- Who was signed in, and the projects, for opening without signal ----
export interface SiteUser {
  id: string;
  name: string;
  role: string;
}
export interface SiteProject {
  id: string;
  name: string;
}
const KNOWN = "apd.site.known";

function remember(key: string, value: string | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private windows: it just won't open without signal.
  }
}
function recall(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export const rememberSite = (user: SiteUser, projects: SiteProject[]) => remember(KNOWN, JSON.stringify({ user, projects }));
export function recallSite(): { user: SiteUser; projects: SiteProject[] } | null {
  try {
    return JSON.parse(recall(KNOWN) ?? "null");
  } catch {
    return null;
  }
}
// On signing out. What's waiting stays, for when the same person signs in.
export const forgetSite = () => remember(KNOWN, null);
