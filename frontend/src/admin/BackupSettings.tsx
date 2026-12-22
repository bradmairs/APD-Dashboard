import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { formatDateTime } from "../format";
import { BackupState, backUpNow, getBackups, needsAttention } from "./backupApi";

const size = (bytes: number) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

// Admin settings → Backups.
export default function BackupSettings() {
  const [state, setState] = useState<BackupState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getBackups().then(setState).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load"));
  }, []);

  async function run() {
    setBusy(true);
    setError(null);
    try {
      setState(await backUpNow());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't back up");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card p-5" aria-labelledby="backup-heading">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 max-w-xl">
          <h2 id="backup-heading" className="text-base font-semibold text-slate-900 dark:text-slate-100">Backups</h2>
          <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
            Everything is backed up each night at 1:15 am: all records, files and photos. Each night is kept for 30 days, then the
            first of each month for a year. To put one back, follow “Backups” in the README on the server.
          </p>
        </div>
        <button type="button" onClick={run} disabled={busy} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50">
          {busy ? "Backing up…" : "Back up now"}
        </button>
      </div>
      {error && <p className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</p>}
      {state && (
        <div className="mt-4 text-sm text-slate-700 dark:text-slate-200 space-y-2" aria-live="polite">
          {state.lastError && (
            <p className="text-red-700 dark:text-red-400">
              The backup on {formatDateTime(state.lastError.at)} didn't work. {state.lastError.message}
            </p>
          )}
          <p>{state.lastSuccess ? <>Last backup: <strong>{formatDateTime(state.lastSuccess)}</strong></> : "No backup yet. The first one runs tonight."}</p>
          {state.backups.length > 0 && (
            <details>
              <summary className="cursor-pointer text-blue-700 dark:text-blue-300">{state.backups.length} kept</summary>
              <ul className="mt-2 max-h-60 overflow-y-auto space-y-1">
                {state.backups.map((b) => <li key={b.name}>{formatDateTime(b.at)} · <code className="text-xs">{b.name}</code> · {size(b.size)}</li>)}
              </ul>
            </details>
          )}
        </div>
      )}
    </section>
  );
}

let checked: Promise<boolean> | null = null; // once per visit

// Across the top for admins when backups have stopped working.
export function BackupWarning() {
  const { user } = useAuth();
  const [warn, setWarn] = useState(false);
  const admin = user?.role === "ADMIN";
  useEffect(() => {
    if (!admin) return;
    let live = true;
    checked ??= getBackups().then(needsAttention).catch(() => false);
    checked.then((w) => live && setWarn(w));
    return () => {
      live = false;
    };
  }, [admin]);
  if (!warn || !admin) return null;
  return (
    <div role="status" className="bg-red-50 text-red-800 border-b border-red-200 dark:bg-red-900/30 dark:text-red-200 dark:border-red-500/30 text-sm px-4 sm:px-6 lg:px-8 py-1.5">
      <strong>Backups aren't working.</strong>{" "}
      <Link to="/admin/settings" className="underline font-medium">See Admin settings</Link>
    </div>
  );
}
