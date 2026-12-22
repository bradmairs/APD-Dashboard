import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import AppLayout from "../components/AppLayout";
import EmptyState from "../components/EmptyState";
import { SkeletonSections } from "../components/Skeleton";
import { useAuth } from "../auth/AuthContext";
import { clearBatchCache } from "../batch";
import { useConfirm } from "../confirm/ConfirmContext";
import { formatDateTime } from "../format";
import { RecycledItem, deleteForGood, getRecycleBin, restoreDeleted } from "../recycleBin";

const PAGE = 100;

// Everything deleted in the last 30 days, to put back.
export default function RecycleBinPage() {
  const { user } = useAuth();
  const confirm = useConfirm();
  const [bin, setBin] = useState<{ keepDays: number; items: RecycledItem[] } | null>(null);
  const [search, setSearch] = useState("");
  const [kind, setKind] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string; to?: string } | null>(null);
  const canRestore = user?.role !== "VIEWER";

  const load = () => getRecycleBin().then(setBin);
  useEffect(() => {
    load().catch((e) => setMessage({ ok: false, text: e instanceof Error ? e.message : "Couldn't load the recycle bin" }));
  }, []);

  const kinds = useMemo(() => [...new Set(bin?.items.map((i) => i.kind))].sort(), [bin]);
  const items = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (bin?.items ?? []).filter(
      (i) => (!kind || i.kind === kind) && (!q || `${i.label} ${i.projectName ?? ""} ${i.deletedByName}`.toLowerCase().includes(q))
    );
  }, [bin, search, kind]);

  async function act(item: RecycledItem, run: () => Promise<{ text: string; to?: string }>) {
    setBusy(item.id);
    setMessage(null);
    try {
      setMessage({ ok: true, ...(await run()) });
      clearBatchCache();
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "That didn't work. Try again." });
    } finally {
      await load().catch(() => {});
      setBusy(null);
    }
  }

  const restore = (item: RecycledItem) =>
    act(item, async () => {
      const { projectId } = await restoreDeleted(item.id);
      return { text: `${item.kind} "${item.label}" is back.`, to: projectId ? `/projects/${projectId}` : undefined };
    });

  async function removeForGood(item: RecycledItem) {
    if (!(await confirm(`Delete "${item.label}" for good? Its files go too, and it can't be restored.`, { confirmLabel: "Delete for good" }))) return;
    await act(item, async () => {
      await deleteForGood(item.id);
      return { text: `"${item.label}" has been deleted for good.` };
    });
  }

  const input = "rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-3 py-2 text-sm";
  return (
    <AppLayout title="Recycle bin" subtitle={`Deleted records can be restored for ${bin?.keepDays ?? 30} days`}>
      {message && (
        <p
          role={message.ok ? "status" : "alert"}
          className={`mb-4 rounded-lg p-3 text-sm ${message.ok ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200" : "bg-red-50 text-red-700 dark:bg-red-900/30 dark:text-red-300"}`}
        >
          {message.text}{" "}
          {message.to && <Link to={message.to} className="underline font-medium">Open the project</Link>}
        </p>
      )}
      {!bin ? (
        !message && <SkeletonSections />
      ) : bin.items.length === 0 ? (
        <div className="card p-4"><EmptyState icon="trash" text="Nothing has been deleted in the last 30 days." /></div>
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-3">
            <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by name, project or person" aria-label="Search the recycle bin" className={`${input} w-full sm:w-80`} />
            <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Type of record" className={input}>
              <option value="">All types</option>
              {kinds.map((k) => <option key={k}>{k}</option>)}
            </select>
          </div>
          <ul className="card divide-y divide-slate-100 dark:divide-slate-700">
            {items.slice(0, shown).map((i) => (
              <li key={i.id} className="p-4 flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex-1 min-w-[14rem]">
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 break-words">{i.label}</div>
                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                    {i.kind}{i.projectName && i.kind !== "Project" ? ` · ${i.projectName}` : ""} · deleted by {i.deletedByName}, {formatDateTime(i.deletedAt)} · {daysLeft(i.goesOn)}
                  </div>
                  {i.projectDeleted && <div className="text-xs text-amber-800 dark:text-amber-300 mt-0.5">Its project has been deleted too. Restore the project first.</div>}
                </div>
                {canRestore && (
                  <div className="flex gap-2">
                    <button type="button" disabled={!!busy || i.projectDeleted} onClick={() => restore(i)} aria-label={`Restore ${i.label}`}
                      className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50">
                      {busy === i.id ? "Working…" : "Restore"}
                    </button>
                    {user?.role === "ADMIN" && (
                      <button type="button" disabled={!!busy} onClick={() => removeForGood(i)} aria-label={`Delete ${i.label} for good`}
                        className="px-3 py-1.5 text-sm rounded-lg text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 disabled:opacity-50">
                        Delete for good
                      </button>
                    )}
                  </div>
                )}
              </li>
            ))}
            {items.length === 0 && <li className="p-4 text-sm text-slate-600 dark:text-slate-300">Nothing matches.</li>}
          </ul>
          {items.length > shown && (
            <button type="button" onClick={() => setShown(shown + PAGE)} className="text-sm font-medium text-blue-700 dark:text-blue-300 hover:underline">
              Show {Math.min(PAGE, items.length - shown)} more
            </button>
          )}
        </div>
      )}
    </AppLayout>
  );
}

function daysLeft(goesOn: string) {
  const days = Math.ceil((new Date(goesOn).getTime() - Date.now()) / 86_400_000);
  return days <= 1 ? "goes tomorrow" : `${days} days left`;
}
