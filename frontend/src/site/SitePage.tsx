import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router";
import gvwLogo from "../assets/gvw-logo.webp";
import { Icon } from "../components/icons";
import { useConfirm } from "../confirm/ConfirmContext";
import { DEFECT_CATEGORY_SUGGESTIONS } from "../defectMeta";
import { formatDate } from "../format";
import { canOpenOffline, keepForOffline } from "./offline";
import { getItems, newId, onItemsChange, recallSite, rememberSite, removeItem, saveItem, SiteItem, SitePhoto, SiteProject, SiteUser } from "./store";
import { sync, SyncResult, takeBack } from "./sync";

// Site mode: record visits and defects with photos on a phone, with or
// without signal. Everything goes onto the phone first, then to the server.

const input = "mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-3 py-2.5 text-base font-normal";
const label = "block text-sm font-medium text-slate-700 dark:text-slate-200";
const big = "flex-1 flex flex-col items-center gap-2 rounded-xl p-5 text-base font-semibold bg-blue-600 text-white hover:bg-blue-700";
const link = "text-sm text-blue-700 dark:text-blue-300 hover:underline";
const PHOTO_TYPES = /\.(jpe?g|png|gif|webp)$/i;
const MAX_PHOTO = 20 * 1024 * 1024;
const today = () => new Date().toLocaleDateString("en-CA");
const message = (e: unknown) => (e instanceof Error && e.message ? e.message : "That couldn't be saved on this phone.");

// Whether there's a server and a sign-in: asked directly, because phones often
// claim to be online with no usable signal.
async function checkIn(): Promise<{ user: SiteUser; projects: SiteProject[] } | "offline" | "signedOut"> {
  try {
    const signal = AbortSignal.timeout(8000);
    const me = await fetch("/api/auth/me", { signal });
    if (me.status === 401) return "signedOut";
    if (!me.ok) return "offline";
    const { id, name, role } = await me.json();
    const res = await fetch("/api/projects", { signal });
    if (!res.ok) return "offline";
    const projects = ((await res.json()) as SiteProject[]).map((p) => ({ id: p.id, name: p.name }));
    projects.sort((a, b) => a.name.localeCompare(b.name));
    const known = { user: { id, name, role }, projects };
    rememberSite(known.user, projects);
    return known;
  } catch {
    return "offline";
  }
}

function Thumb({ photo, onRemove }: { photo: SitePhoto; onRemove?: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!photo.bytes) return;
    const u = URL.createObjectURL(new Blob([photo.bytes], { type: photo.type }));
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [photo.bytes, photo.type]);
  return (
    <div className="relative w-20 h-20 rounded-lg overflow-hidden bg-slate-200 dark:bg-slate-700">
      {url && <img src={url} alt={photo.name} className="w-full h-full object-cover" />}
      {onRemove && (
        <button type="button" onClick={onRemove} aria-label={`Remove ${photo.name}`} className="absolute top-0 right-0 w-8 h-8 rounded-bl-lg bg-black/70 text-white text-lg leading-none">×</button>
      )}
    </div>
  );
}

function ItemForm({ start, queued, projects, onClose }: { start: SiteItem; queued: boolean; projects: SiteProject[]; onClose: (saved: boolean) => void }) {
  const [item, setItem] = useState(start);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const confirm = useConfirm();
  const latest = useRef(start);
  const isVisit = item.kind === "visit";
  // The project may have been archived since, but still counts.
  const choices = item.projectId && !projects.some((p) => p.id === item.projectId) ? [{ id: item.projectId, name: item.projectName }, ...projects] : projects;

  // Each change goes straight onto the phone. Drafts stay drafts until Save.
  const change = useCallback((next: Partial<SiteItem>) => {
    latest.current = { ...latest.current, ...next };
    setItem(latest.current);
    return saveItem(latest.current).then(() => setError(null), (e) => setError(message(e)));
  }, []);
  const set = (key: string) => (e: { target: { value: string } }) => void change({ fields: { ...latest.current.fields, [key]: e.target.value } });

  async function addPhotos(files: File[]) {
    setBusy(true);
    const problems: string[] = [];
    for (const f of files) {
      if (!PHOTO_TYPES.test(f.name)) problems.push(`${f.name} isn't a JPG, PNG, GIF or WebP photo.`);
      else if (f.size > MAX_PHOTO) problems.push(`${f.name} is over 20 MB.`);
      else {
        const before = latest.current;
        const next = { ...before, photos: [...before.photos, { id: newId(), name: f.name, type: f.type, size: f.size, bytes: await f.arrayBuffer() }] };
        try {
          await saveItem(next);
          latest.current = next;
          setItem(next);
        } catch (e) {
          problems.push(message(e));
          break;
        }
      }
    }
    setError(problems.join(" ") || null);
    setBusy(false);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      await saveItem({ ...latest.current, state: "waiting", error: null });
      onClose(true);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }

  const text = (key: string, name: string, rows = 3) => (
    <label className={label}>
      {name}
      <textarea rows={rows} value={item.fields[key] ?? ""} onChange={set(key)} className={input} />
    </label>
  );
  const line = (key: string, name: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <label className={label}>
      {name}
      <input value={item.fields[key] ?? ""} onChange={set(key)} className={input} {...extra} />
    </label>
  );

  return (
    <form onSubmit={save} className="space-y-4">
      <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{isVisit ? "Site visit" : "Defect"}</h1>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <label className={label}>
        Project
        <select
          required
          disabled={item.recordSent}
          value={item.projectId}
          onChange={(e) => change({ projectId: e.target.value, projectName: choices.find((p) => p.id === e.target.value)?.name ?? "" })}
          className={input}
        >
          <option value="">Choose a project</option>
          {choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </label>
      {/* Already on the server: only the photos are still to go. */}
      {!item.recordSent && (isVisit ? (
        <>
          {line("date", "Date", { type: "date", required: true })}
          {line("location", "Location", { required: true })}
          {text("purpose", "Purpose", 2)}
          {text("notes", "Notes", 5)}
          {text("outcomes", "Outcomes and actions")}
        </>
      ) : (
        <>
          {line("title", "What's wrong", { required: true })}
          {line("location", "Location")}
          {text("description", "Details")}
          {line("category", "Category", { list: "site-categories" })}
          <datalist id="site-categories">{DEFECT_CATEGORY_SUGGESTIONS.map((c) => <option key={c} value={c} />)}</datalist>
          {line("assignedTo", "Who should fix it")}
          {line("dueDate", "Fix by", { type: "date" })}
        </>
      ))}
      <div>
        <div className={label}>Photos</div>
        <div className="flex flex-wrap gap-2 mt-1">
          {item.photos.map((p) => (
            <Thumb key={p.id} photo={p} onRemove={p.bytes ? () => void change({ photos: latest.current.photos.filter((x) => x.id !== p.id) }) : undefined} />
          ))}
        </div>
        <div className="flex gap-2 mt-2">
          {([["Take photo", true], ["Choose photos", false]] as const).map(([name, camera]) => (
            <label key={name} className="flex-1 text-center cursor-pointer rounded-lg border border-slate-300 dark:border-slate-600 px-3 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 focus-within:ring-2 focus-within:ring-blue-500">
              {name}
              <input
                type="file"
                accept="image/*"
                multiple={!camera}
                {...(camera ? { capture: "environment" as const } : {})}
                disabled={busy}
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  e.target.value = "";
                  void addPhotos(files);
                }}
                className="sr-only"
              />
            </label>
          ))}
        </div>
      </div>
      <button type="submit" disabled={busy} className="w-full rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 px-4 py-3 text-base font-semibold">{busy ? "Saving…" : "Save"}</button>
      <div className="flex justify-between">
        <button type="button" onClick={async () => {
          if (queued) await saveItem({ ...latest.current, state: "waiting" }).catch(() => undefined);
          onClose(false);
        }} className={link}>{queued ? "Back" : "Finish later"}</button>
        <button
          type="button"
          onClick={async () => {
            if (!(await confirm(item.recordSent ? "Remove the photos that haven't been sent? The record itself is already on the dashboard." : "Delete this from your phone? It hasn't been sent, so it can't be brought back."))) return;
            await removeItem(item.id);
            onClose(false);
          }}
          className="text-sm text-red-700 dark:text-red-400 hover:underline"
        >
          Delete
        </button>
      </div>
    </form>
  );
}

const titleOf = (i: SiteItem) => (i.kind === "visit" ? `Visit${i.fields.location ? `: ${i.fields.location}` : ""}` : `Defect${i.fields.title ? `: ${i.fields.title}` : ""}`);

export default function SitePage() {
  const [known, setKnown] = useState(recallSite);
  const [state, setState] = useState<"checking" | "online" | "offline" | "signedOut">("checking");
  const [items, setItems] = useState<SiteItem[]>([]);
  // `queued`: it was waiting to send, so it goes back to that unless deleted.
  const [editing, setEditing] = useState<{ item: SiteItem; queued: boolean } | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState<boolean | null>(null);
  const [sending, setSending] = useState(false);
  const userId = known?.user.id;
  const checking = useRef(false);

  const refresh = useCallback(() => {
    if (userId) getItems(userId).then(setItems, () => setError("This browser won't let the page save anything. If it's a private window, open it in a normal one."));
  }, [userId]);
  useEffect(() => {
    refresh();
    return onItemsChange(refresh);
  }, [refresh]);

  const send = useCallback(async () => {
    if (checking.current) return;
    checking.current = true;
    setSending(true);
    try {
      const found = await checkIn();
      if (typeof found === "string") return setState(found);
      setKnown(found);
      setState("online");
      const result: SyncResult = await sync(found.user.id);
      if (result !== "done") setState(result);
    } catch {
      // Shown by refresh() if the phone won't store anything.
    } finally {
      checking.current = false;
      setSending(false);
    }
  }, []);

  useEffect(() => {
    document.title = "Site mode";
    void send();
    // Asks the phone not to clear this when it's short of space.
    navigator.storage?.persist?.().catch(() => undefined);
    const wake = () => {
      if (document.visibilityState === "visible") void send();
    };
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
    const timer = window.setInterval(wake, 30_000);
    return () => {
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
      window.clearInterval(timer);
    };
  }, [send]);

  useEffect(() => {
    if (state === "online") void keepForOffline().then(setReady);
  }, [state]);

  const start = (kind: SiteItem["kind"]) => {
    const last = [...items].reverse().find((i) => i.projectId);
    setNote(null);
    setEditing({ queued: false, item: {
      id: newId(), userId: userId!, kind, state: "draft", projectId: last?.projectId ?? "", projectName: last?.projectName ?? "",
      fields: { date: today() }, photos: [], createdAt: new Date().toISOString(), recordSent: false, error: null,
    } });
  };

  const edit = async (i: SiteItem) => {
    setNote(null);
    try {
      const item = await takeBack(i.id);
      if (item) setEditing({ item, queued: i.state === "waiting" });
    } catch (e) {
      setError(message(e));
    }
  };

  const drafts = items.filter((i) => i.state === "draft");
  const waiting = items.filter((i) => i.state === "waiting");
  const status = useMemo(() => {
    if (state === "checking") return "Checking for signal…";
    if (state === "offline") return "No signal. Keep going: everything is saved on this phone.";
    if (state === "signedOut") return waiting.length ? "Sign in to send what's waiting." : "You're signed out.";
    return waiting.some((i) => !i.error) && sending ? "Sending…" : "Online";
  }, [state, waiting, sending]);

  const row = (i: SiteItem) => (
    <li key={i.id} className="card p-3">
      <button type="button" disabled={sending && i.state === "waiting" && !i.error} onClick={() => edit(i)} className="w-full text-left">
        <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 break-words">{titleOf(i)}</span>
        <span className="block text-xs text-slate-600 dark:text-slate-300 mt-0.5">
          {[i.projectName || "No project yet", formatDate(i.createdAt), i.photos.length > 0 && `${i.photos.length} photo${i.photos.length === 1 ? "" : "s"}`].filter(Boolean).join(" · ")}
        </span>
      </button>
      {i.error && (
        <p className="mt-2 text-sm text-red-700 dark:text-red-400">
          Not sent: {i.error}{" "}
          <button type="button" className="underline" onClick={() => void saveItem({ ...i, error: null }).then(send)}>Try again</button>
        </p>
      )}
    </li>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 px-4 py-4">
      <div className="max-w-lg mx-auto space-y-5">
        <header className="flex items-center justify-between gap-3">
          <Link to="/" aria-label="Back to the dashboard" className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100"><img src={gvwLogo} alt="Goulburn Valley Water" className="h-10 w-auto" /> Site mode</Link>
          <Link to="/" className={link}>Dashboard</Link>
        </header>
        <p role="status" className={`text-sm rounded-lg px-3 py-2 ${state === "online" || state === "checking" ? "bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200" : "bg-amber-50 dark:bg-amber-500/15 text-amber-900 dark:text-amber-200"}`}>
          {status}
          {state === "signedOut" && <> <Link to="/login" state={{ from: "/site" }} className="underline font-medium">Sign in</Link></>}
        </p>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        {!known && state === "offline" && <p className="card p-4 text-sm text-slate-700 dark:text-slate-200">Open this page once with signal first, so it knows who you are and your projects.</p>}
        {known?.user.role === "VIEWER" && <p className="card p-4 text-sm text-slate-700 dark:text-slate-200">Your account can only view, so it can't record visits or defects.</p>}

        {known && known.user.role !== "VIEWER" && (editing ? (
          <ItemForm
            key={editing.item.id}
            start={editing.item}
            queued={editing.queued}
            projects={known.projects}
            onClose={(saved) => {
              setEditing(null);
              window.scrollTo(0, 0);
              setNote(saved ? "Saved on this phone. It's sent as soon as there's signal." : null);
              if (saved) void send();
            }}
          />
        ) : (
          <>
            {note && <p className="text-sm text-emerald-800 dark:text-emerald-300">{note}</p>}
            <div className="flex gap-3">
              <button type="button" onClick={() => start("visit")} className={big}><Icon name="camera" className="w-7 h-7" />Site visit</button>
              <button type="button" onClick={() => start("defect")} className={big}><Icon name="alert" className="w-7 h-7" />Defect</button>
            </div>
            {drafts.length > 0 && (
              <section>
                <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2">Not finished</h2>
                <ul className="space-y-2">{drafts.map(row)}</ul>
              </section>
            )}
            <section>
              <h2 className="text-sm font-semibold text-slate-800 dark:text-slate-100 mb-2">Waiting to send</h2>
              {waiting.length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-300">Nothing waiting.</p> : <ul className="space-y-2">{waiting.map(row)}</ul>}
            </section>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              {!canOpenOffline()
                ? "This address isn't secure (HTTPS), so the page can't open without signal. Keep it open while you're on site."
                : ready || state === "offline"
                  ? `Ready to open without signal. Add it to your home screen to find it quickly. Recording as ${known.user.name}.`
                  : "Getting ready to open without signal…"}
            </p>
          </>
        ))}
      </div>
    </div>
  );
}
