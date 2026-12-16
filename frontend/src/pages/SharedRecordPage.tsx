import { FormEvent, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import gvwLogo from "../assets/gvw-logo.png";
import { getSharedRecord, respondToShared, SharedRecord } from "../share/api";

// What a contractor sees when they open a share link (5.3): one RFI or
// defect, its files, earlier replies, and a form to respond. No account,
// no dashboard around it.
export default function SharedRecordPage() {
  const { token = "" } = useParams<{ token: string }>();
  const [record, setRecord] = useState<SharedRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [markDone, setMarkDone] = useState(false);
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<string | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = () =>
    getSharedRecord(token)
      .then(setRecord)
      .catch((e) => setError(e instanceof Error ? e.message : "This link can't be opened."));
  useEffect(() => {
    document.title = "GVW: respond to a request";
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSending(true);
    setSendError(null);
    try {
      const form = new FormData();
      form.append("message", message);
      if (markDone) form.append("markDone", "true");
      files.forEach((f) => form.append("files", f));
      const r = await respondToShared(token, form);
      setSent(`Thanks, your response has been sent to GVW${r.files ? ` with ${r.files} file${r.files === 1 ? "" : "s"}` : ""}.`);
      setMessage("");
      setMarkDone(false);
      setFiles([]);
      if (fileInput.current) fileInput.current.value = "";
      load();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Couldn't send your response.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 py-8 px-4">
      <main className="max-w-2xl mx-auto space-y-5">
        <header className="flex items-center gap-3">
          <img src={gvwLogo} alt="Goulburn Valley Water" className="h-12 w-auto" />
          <div>
            <div className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400">Asset & Project Delivery</div>
            <div className="text-sm font-medium text-slate-700 dark:text-slate-200">{record ? record.projectName : "Shared request"}</div>
          </div>
        </header>

        {error ? (
          <div className="card p-6">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">This link can't be opened</h1>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{error}</p>
          </div>
        ) : !record ? (
          <div className="card p-6 shimmer h-40" aria-busy="true" />
        ) : (
          <>
            <section className="card p-6 space-y-4">
              <div>
                <div className="text-xs font-medium uppercase tracking-wider text-blue-700 dark:text-blue-300">{record.kind === "rfi" ? "Request for information" : "Defect"}</div>
                <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100 mt-1">{record.title}</h1>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Shared with {record.recipientName}
                  {record.contact && <> by {record.contact}</>} · link works until {new Date(record.expiresAt).toLocaleDateString("en-AU")}
                </p>
              </div>
              <dl className="space-y-3 text-sm">
                {record.fields.map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{k}</dt>
                    <dd className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap">{v}</dd>
                  </div>
                ))}
              </dl>
              {record.files.length > 0 && (
                <div>
                  <h2 className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Files</h2>
                  <ul className="text-sm space-y-1">
                    {record.files.map((f) => (
                      <li key={f.id}>
                        <a href={`/api/share/${token}/files/${f.id}`} className="text-blue-700 dark:text-blue-300 underline">{f.originalName}</a>
                        <span className="text-xs text-slate-500 dark:text-slate-400"> ({Math.max(1, Math.round(f.size / 1024))} KB)</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {record.responses.length > 0 && (
              <section className="card p-6">
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">Responses sent</h2>
                <ul className="space-y-3">
                  {record.responses.map((r, i) => (
                    <li key={i} className="text-sm border-l-2 border-blue-200 dark:border-blue-500/40 pl-3">
                      <div className="text-xs text-slate-500 dark:text-slate-400">{r.authorName.replace(" (via share link)", "")} · {new Date(r.createdAt).toLocaleString("en-AU")}</div>
                      <div className="text-slate-800 dark:text-slate-100 whitespace-pre-wrap mt-0.5">{r.body}</div>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="card p-6">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-3">Your response</h2>
              {sent && <p className="mb-3 text-sm text-emerald-700 dark:text-emerald-300" role="status">{sent}</p>}
              {sendError && <p className="mb-3 text-sm text-red-700 dark:text-red-400" role="alert">{sendError}</p>}
              <form onSubmit={submit} className="space-y-3">
                <label className="block">
                  <span className="sr-only">Response</span>
                  <textarea rows={5} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={record.kind === "rfi" ? "Your answer to the RFI" : "What was done, and when"}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-3 py-2 text-sm" />
                </label>
                <label className="block text-sm">
                  <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">Attach files (up to 5, 20 MB each: PDF, Office, images, DWG, ZIP)</span>
                  <input ref={fileInput} type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.gif,.txt,.csv,.dwg,.zip"
                    onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} className="text-sm" />
                </label>
                {record.canMarkDone && (
                  <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                    <input type="checkbox" checked={markDone} onChange={(e) => setMarkDone(e.target.checked)} />
                    {record.doneLabel}
                  </label>
                )}
                <button type="submit" disabled={sending || (!message.trim() && files.length === 0)} className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
                  {sending ? "Sending…" : "Send to GVW"}
                </button>
              </form>
            </section>
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center">This page shows only the item shared with you. Keep the link to yourself: anyone with it can respond.</p>
          </>
        )}
      </main>
    </div>
  );
}
