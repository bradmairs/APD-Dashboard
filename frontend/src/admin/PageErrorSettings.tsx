import { useEffect, useState } from "react";
import { handle } from "../api";
import { formatDateTime } from "../format";

interface PageError {
  id: string;
  message: string;
  detail: string | null;
  page: string;
  appVersion: string;
  browser: string;
  userName: string | null;
  count: number;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedAt: string | null;
}

const URL = "/api/admin/settings/page-errors";

function asText(e: PageError) {
  return [
    e.message,
    `Page: ${e.page}`,
    `Version ${e.appVersion}, ${e.browser}`,
    `Seen ${e.count} time${e.count === 1 ? "" : "s"}, last ${formatDateTime(e.lastSeenAt)}`,
    e.detail ?? "",
  ].join("\n");
}

// Admin settings → Page errors.
export default function PageErrorSettings() {
  const [errors, setErrors] = useState<PageError[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => {
    fetch(URL).then((r) => handle<PageError[]>(r)).then(setErrors).catch((e) => setProblem(e instanceof Error ? e.message : "Couldn't load"));
  }, []);

  async function resolve(e: PageError, resolved: boolean) {
    setProblem(null);
    try {
      const saved = await fetch(`${URL}/${e.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ resolved }) }).then((r) => handle<PageError>(r));
      setErrors((all) => all?.map((x) => (x.id === e.id ? saved : x)) ?? null);
    } catch (err) {
      setProblem(err instanceof Error ? err.message : "Couldn't save");
    }
  }

  async function copy(e: PageError) {
    try {
      await navigator.clipboard.writeText(asText(e));
      setCopied(e.id);
    } catch {
      setProblem("Couldn't copy. Open Details and copy it from there.");
    }
  }

  const row = (e: PageError) => (
    <li key={e.id} className="py-3">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-64">
          <p className="font-medium text-slate-900 dark:text-slate-100 break-words">{e.message}</p>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">
            <a href={e.page.startsWith("/") ? e.page : undefined} className="text-blue-700 dark:text-blue-300 hover:underline break-all">{e.page}</a>
            {" "}· {e.count === 1 ? "once" : `${e.count} times`}, last {formatDateTime(e.lastSeenAt)}
            {e.userName && <> by {e.userName}</>} · {e.browser} · version {e.appVersion}
          </p>
        </div>
        <div className="flex gap-3 text-sm shrink-0">
          <button type="button" onClick={() => copy(e)} className="text-blue-700 dark:text-blue-300 hover:underline">{copied === e.id ? "Copied" : "Copy"}</button>
          <button type="button" onClick={() => resolve(e, !e.resolvedAt)} className="text-blue-700 dark:text-blue-300 hover:underline">{e.resolvedAt ? "Reopen" : "Mark as fixed"}</button>
        </div>
      </div>
      {e.detail && (
        <details className="mt-1">
          <summary className="cursor-pointer text-xs text-slate-600 dark:text-slate-300">Details</summary>
          <pre className="mt-1 max-h-60 overflow-auto rounded bg-slate-50 dark:bg-slate-900 p-2 text-xs text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-all">{e.detail}</pre>
        </details>
      )}
    </li>
  );

  const open = errors?.filter((e) => !e.resolvedAt) ?? [];
  const fixed = errors?.filter((e) => e.resolvedAt) ?? [];
  return (
    <section className="card p-5" aria-labelledby="page-errors-heading">
      <h2 id="page-errors-heading" className="text-base font-semibold text-slate-900 dark:text-slate-100">Page errors</h2>
      <p className="text-sm text-slate-600 dark:text-slate-300 mt-1 max-w-xl">
        When something breaks on a page, it's recorded here with the page, the person and the browser. Use Copy to send one to whoever
        looks after the dashboard. One marked as fixed comes back if it happens again. Each is kept for 90 days after it was last seen.
      </p>
      {problem && <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-400">{problem}</p>}
      {errors && open.length === 0 && <p className="mt-3 text-sm text-slate-700 dark:text-slate-200">No page errors.</p>}
      {open.length > 0 && <ul className="mt-2 text-sm divide-y divide-slate-200 dark:divide-slate-700">{open.map(row)}</ul>}
      {fixed.length > 0 && (
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer text-blue-700 dark:text-blue-300">{fixed.length} marked as fixed</summary>
          <ul className="divide-y divide-slate-200 dark:divide-slate-700">{fixed.map(row)}</ul>
        </details>
      )}
    </section>
  );
}
