import { useEffect, useState } from "react";
import AppLayout from "../components/AppLayout";
import { useConfirm } from "../confirm/ConfirmContext";
import { formatDateTime } from "../format";
import ApprovalLimitSettings from "../admin/ApprovalLimitSettings";
import TenderDefaultSettings from "../admin/TenderDefaultSettings";
import PageErrorSettings from "../admin/PageErrorSettings";
import BackupSettings from "../admin/BackupSettings";
import { DemoDataState, getDemoData, setDemoData } from "../admin/demoApi";

// Admin settings: demo data on or off, approval limits, backups and page errors.
export default function AdminSettingsPage() {
  const confirm = useConfirm();
  const [state, setState] = useState<DemoDataState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    getDemoData().then(setState).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load"));
  }, []);

  async function change(next: { on: boolean } | { reset: true }) {
    if (!state) return;
    const c = state.counts;
    const removing = `${c.projects} demo project${c.projects === 1 ? "" : "s"} and everything in them, ${c.users} demo user${c.users === 1 ? "" : "s"}, ${c.suggestions} tool suggestions, ${c.links} TRIM links, ${c.templates} task template and ${c.lessons} general lessons`;
    const ok =
      "reset" in next
        ? await confirm(`Reset the demo data? This removes ${removing}, then creates a fresh set dated from today. Your own projects and data are not touched.`, { confirmLabel: "Reset demo data" })
        : next.on
          ? await confirm("Turn demo data on? This adds 9 example projects (one in every status) with records in every part of the dashboard, plus 3 demo users. They're marked Demo and come out again when you turn demo data off.", { confirmLabel: "Turn on" })
          : await confirm(`Turn demo data off? This removes ${removing}. Your own projects and data are not touched.`, { confirmLabel: "Turn off and remove" });
    if (!ok) return;
    setBusy("reset" in next ? "Resetting…" : next.on ? "Adding demo data…" : "Removing demo data…");
    setError(null);
    setMessage(null);
    try {
      const s = await setDemoData(next);
      setState(s);
      setMessage("reset" in next ? "Demo data reset." : s.on ? "Demo data is on." : "Demo data is off and has been removed.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change the demo data");
    } finally {
      setBusy(null);
    }
  }

  return (
    <AppLayout title="Admin settings" subtitle="Settings that apply to everyone using the dashboard">
      <div className="max-w-3xl space-y-5">
        <section className="card p-5" aria-labelledby="demo-heading">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0 max-w-xl">
              <h2 id="demo-heading" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Demo data
              </h2>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">
                Example projects for showing the dashboard off: one in every status, with records in every register, gateway and
                audit checklist, monthly reports, site photos and files. Everything is marked <strong>Demo</strong>, and turning it
                off removes only the demo data, never your own projects.
              </p>
            </div>
            {state && (
              <button
                type="button"
                role="switch"
                aria-checked={state.on}
                aria-labelledby="demo-heading"
                disabled={!!busy}
                onClick={() => change({ on: !state.on })}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  state.on ? "bg-blue-600" : "bg-slate-300 dark:bg-slate-600"
                }`}
              >
                <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${state.on ? "translate-x-6" : "translate-x-1"}`} />
              </button>
            )}
          </div>

          {error && <p className="mt-3 text-sm text-red-700 dark:text-red-400">{error}</p>}
          {busy && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300" aria-live="polite">{busy}</p>}
          {message && !busy && <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-300" aria-live="polite">{message}</p>}

          {state && (
            <div className="mt-4 space-y-4">
              <p className="text-sm">
                <span className={`font-semibold ${state.on ? "text-blue-700 dark:text-blue-300" : "text-slate-700 dark:text-slate-200"}`}>{state.on ? "On" : "Off"}</span>
                {state.on && (
                  <span className="text-slate-600 dark:text-slate-300">
                    {" "}· {state.counts.projects} projects, {state.counts.users} demo users, {state.counts.suggestions} tool suggestions, {state.counts.links} TRIM links
                  </span>
                )}
                {state.changedAt && (
                  <span className="block text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    Last changed by {state.changedBy} on {formatDateTime(state.changedAt)}
                  </span>
                )}
              </p>

              {state.on && (
                <>
                  <div className="rounded-lg bg-slate-50 dark:bg-slate-800/60 p-4 text-sm space-y-2">
                    <h3 className="font-semibold text-slate-800 dark:text-slate-100">Signing in as the demo people</h3>
                    <p className="text-slate-600 dark:text-slate-300">
                      All use the password <code className="px-1 rounded bg-white dark:bg-slate-700">{state.demoPassword}</code>. Change it
                      before showing the demo to anyone outside your team.
                    </p>
                    <ul className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-slate-700 dark:text-slate-200">
                      <li><code>a.nguyen@example.com</code>: PM, Northvale and Westfield</li>
                      <li><code>s.patel@example.com</code>: PM, Eastbrook, Hillcrest, Oakvale</li>
                      <li><code>j.wilson@example.com</code>: PM, Southridge and Lakeside</li>
                      <li><code>m.obrien@example.com</code>: PM, Kingsford and Riverbend</li>
                      <li><code>r.thompson@example.com</code>: Project Director (approvals)</li>
                      <li><code>k.fraser@example.com</code>: Viewer (read only)</li>
                    </ul>
                    <p className="text-slate-600 dark:text-slate-300">
                      Eastbrook's Procurement & Tendering section is password protected; its password is{" "}
                      <code className="px-1 rounded bg-white dark:bg-slate-700">{state.lockPassword}</code>.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" disabled={!!busy} onClick={() => change({ reset: true })} className="px-3 py-1.5 text-sm rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50">
                      Reset demo data
                    </button>
                    <span className="text-xs text-slate-500 dark:text-slate-400">Puts the demo back as it started, dated from today (handy before a presentation).</span>
                  </div>
                </>
              )}
            </div>
          )}
        </section>
        <ApprovalLimitSettings />
        <TenderDefaultSettings />
        <BackupSettings />
        <PageErrorSettings />
      </div>
    </AppLayout>
  );
}
