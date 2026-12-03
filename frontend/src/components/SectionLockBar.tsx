import { FormEvent, useCallback, useEffect, useState } from "react";
import { useConfirm } from "../confirm/ConfirmContext";

// The password lock on a sensitive project section (Procurement &
// Tendering): set/change/remove it (project manager or admin), unlock it,
// or — for an admin who's been asked to — override it. The server enforces
// the lock; this only drives it. See backend/src/sectionLocks.ts.

export interface SectionLockState {
  section: string;
  label: string;
  locked: boolean;
  unlocked: boolean;
  setByName: string | null;
  updatedAt: string | null;
  canManage: boolean;
  isAdmin: boolean;
}

async function call(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || `Request failed: ${res.status}`);
  }
}

export function useSectionLock(projectId: string, section: string) {
  const [state, setState] = useState<SectionLockState | null>(null);
  const reload = useCallback(async () => {
    const res = await fetch(`/api/projects/${projectId}/locks`);
    if (!res.ok) return;
    const list = (await res.json()) as SectionLockState[];
    setState(list.find((l) => l.section === section) ?? null);
  }, [projectId, section]);
  useEffect(() => {
    reload();
  }, [reload]);
  return { state, reload };
}

const input =
  "rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-1.5 text-sm";
const btn =
  "px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50";
const primary = "px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50";

export default function SectionLockBar({
  projectId,
  state,
  onChanged,
}: {
  projectId: string;
  state: SectionLockState;
  // Called after anything that changes what the user can see.
  onChanged: () => Promise<void> | void;
}) {
  const confirm = useConfirm();
  const base = `/api/projects/${projectId}/locks/${state.section}`;
  const [mode, setMode] = useState<"idle" | "set" | "change" | "remove">("idle");
  const [password, setPassword] = useState("");
  const [password2, setPassword2] = useState("");
  const [current, setCurrent] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function reset() {
    setMode("idle");
    setPassword("");
    setPassword2("");
    setCurrent("");
    setError(null);
  }

  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      reset();
      await onChanged();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function unlock(e: FormEvent) {
    e.preventDefault();
    await run(() => call(`${base}/unlock`, "POST", { password }));
  }

  async function savePassword(e: FormEvent) {
    e.preventDefault();
    if (password !== password2) {
      setError("The two passwords don't match");
      return;
    }
    await run(() => call(base, "PUT", { password, currentPassword: current || undefined }));
  }

  async function removePassword(e: FormEvent) {
    e.preventDefault();
    await run(() => call(base, "DELETE", { currentPassword: current || undefined }));
  }

  async function adminOverride() {
    const ok = await confirm(
      `Admin override: this opens ${state.label} without its password${
        state.setByName ? `, which ${state.setByName} set` : ""
      }. Only continue if you're authorised to see it (for example the project manager has asked you to). The override is recorded on the project's activity.`
    );
    if (!ok) return;
    await run(() => call(`${base}/admin-unlock`, "POST", { confirm: true }));
  }

  const errorBox = error && <p className="text-sm text-red-600 dark:text-red-400 mt-2">{error}</p>;

  // Locked and not open for this user: the unlock card stands in for the
  // section's content.
  if (state.locked && !state.unlocked) {
    return (
      <div className="bg-white dark:bg-slate-800 rounded-lg border border-amber-300 dark:border-amber-700 shadow-sm p-5">
        <div className="flex items-start gap-3">
          <span aria-hidden className="text-2xl leading-none">🔒</span>
          <div className="flex-1 min-w-0">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {state.label} is password protected
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-0.5">
              {state.setByName ? `${state.setByName} has` : "The project manager has"} protected the tenders, tender
              submissions and procurement checklist on this project. Enter the section's password to open it.
            </p>
            <form onSubmit={unlock} className="mt-3 flex flex-wrap items-center gap-2">
              <input
                type="password"
                autoComplete="off"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Section password"
                aria-label="Section password"
                className={input}
              />
              <button type="submit" disabled={busy || !password} className={primary}>
                {busy ? "Unlocking…" : "Unlock"}
              </button>
              {state.isAdmin && (
                <button type="button" onClick={adminOverride} disabled={busy} className={`${btn} ml-auto`}>
                  Admin override…
                </button>
              )}
            </form>
            {errorBox}
            <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
              Unlocking lasts 8 hours on this browser. This isn't your login password.
            </p>
          </div>
        </div>
      </div>
    );
  }

  // Open (unlocked, or not protected): a slim bar with the controls.
  if (!state.locked && !state.canManage) return null;
  return (
    <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-700 dark:text-slate-200">
          {state.locked ? (
            <>
              🔓 <b>{state.label}</b> is password protected — unlocked for you.
            </>
          ) : (
            <>
              <b>{state.label}</b> isn't password protected.
            </>
          )}
        </span>
        <div className="ml-auto flex flex-wrap gap-2">
          {state.locked && (
            <button type="button" className={btn} disabled={busy} onClick={() => run(() => call(`${base}/relock`, "POST"))}>
              Lock now
            </button>
          )}
          {state.canManage && mode === "idle" && (
            <>
              <button type="button" className={btn} onClick={() => setMode(state.locked ? "change" : "set")}>
                {state.locked ? "Change password" : "Protect with a password"}
              </button>
              {state.locked && (
                <button type="button" className={btn} onClick={() => setMode("remove")}>
                  Remove password
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {(mode === "set" || mode === "change") && (
        <form onSubmit={savePassword} className="mt-3 flex flex-wrap items-end gap-2">
          {mode === "change" && !state.isAdmin && (
            <input type="password" autoComplete="off" required value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" aria-label="Current password" className={input} />
          )}
          <input type="password" autoComplete="new-password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="New password (6+ characters)" aria-label="New password" className={input} />
          <input type="password" autoComplete="new-password" required value={password2} onChange={(e) => setPassword2(e.target.value)} placeholder="Repeat it" aria-label="Repeat new password" className={input} />
          <button type="submit" disabled={busy} className={primary}>Save</button>
          <button type="button" onClick={reset} className={btn}>Cancel</button>
          <p className="w-full text-xs text-slate-500 dark:text-slate-400">
            Pick a password just for this section, not your login. Anyone you share it with can open the section; an
            admin can override it if it's forgotten.
          </p>
        </form>
      )}
      {mode === "remove" && (
        <form onSubmit={removePassword} className="mt-3 flex flex-wrap items-center gap-2">
          {!state.isAdmin && (
            <input type="password" autoComplete="off" required value={current} onChange={(e) => setCurrent(e.target.value)} placeholder="Current password" aria-label="Current password" className={input} />
          )}
          <button type="submit" disabled={busy} className={primary}>Remove password</button>
          <button type="button" onClick={reset} className={btn}>Cancel</button>
        </form>
      )}
      {errorBox}
    </div>
  );
}
