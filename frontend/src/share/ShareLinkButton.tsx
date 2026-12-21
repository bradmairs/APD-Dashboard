import { FormEvent, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useAuth } from "../auth/AuthContext";
import { useConfirm } from "../confirm/ConfirmContext";
import { formatDate } from "../format";
import { createShareLink, listShareLinks, revokeShareLink, ShareLinkView } from "./api";

// "Share with contractor" on an RFI or defect (5.3): makes a link the
// contractor can open without an account to answer that one record.
export default function ShareLinkButton({ entityType, entityId, label }: { entityType: "rfi" | "defect"; entityId: string; label: string }) {
  const { isViewer } = useAuth();
  const [open, setOpen] = useState(false);
  if (isViewer) return null;
  return (
    <>
      <button data-edit type="button" onClick={() => setOpen(true)} className="icon-btn" title="Share with a contractor" aria-label={`Share ${label} with a contractor`}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4" aria-hidden="true">
          <path d="M10 14a5 5 0 0 0 7.07 0l2.83-2.83a5 5 0 0 0-7.07-7.07L11.5 5.43" />
          <path d="M14 10a5 5 0 0 0-7.07 0L4.1 12.83a5 5 0 0 0 7.07 7.07l1.33-1.33" />
        </svg>
      </button>
      {open && <ShareDialog entityType={entityType} entityId={entityId} label={label} onClose={() => setOpen(false)} />}
    </>
  );
}

const input = "w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm";

function ShareDialog({ entityType, entityId, label, onClose }: { entityType: "rfi" | "defect"; entityId: string; label: string; onClose: () => void }) {
  const confirm = useConfirm();
  const [links, setLinks] = useState<ShareLinkView[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [days, setDays] = useState(14);
  const [made, setMade] = useState<{ url: string; recipient: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = () => listShareLinks(entityType, entityId).then(setLinks).catch(() => {});
  useEffect(() => {
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const link = await createShareLink({ entityType, entityId, recipientName: name, recipientEmail: email || undefined, days });
      setMade({ url: link.url ?? `${window.location.origin}/share/${link.token}`, recipient: link.recipientName });
      setName("");
      setEmail("");
      reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't make the link");
    } finally {
      setBusy(false);
    }
  }

  async function revoke(l: ShareLinkView) {
    if (!(await confirm(`Withdraw the link for ${l.recipientName}? It stops working straight away.`, { confirmLabel: "Withdraw link" }))) return;
    await revokeShareLink(l.id);
    reload();
  }

  const mailto = made
    ? `mailto:${encodeURIComponent(links.find((l) => l.recipientName === made.recipient)?.recipientEmail ?? "")}?subject=${encodeURIComponent(`GVW: ${label}`)}&body=${encodeURIComponent(`Hello,\n\nPlease use this link to see and respond to ${entityType === "rfi" ? "the RFI" : "the defect"} "${label}". You can attach files. No account is needed.\n\n${made.url}\n\nThe link works for ${days} days.\n`)}`
    : "";

  return createPortal(
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex justify-end z-50 animate-fade-in" onMouseDown={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Share with a contractor" onMouseDown={(e) => e.stopPropagation()}
        className="bg-white dark:bg-slate-900 shadow-xl w-full max-w-lg h-full overflow-y-auto animate-slide-in-right border-l border-slate-200 dark:border-slate-800">
        <div className="p-6 space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Share with a contractor</h2>
            <p className="text-sm text-slate-600 dark:text-slate-300 mt-1">{label}</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-2">
              The link opens this {entityType === "rfi" ? "RFI" : "defect"} only. The contractor can read it{entityType === "rfi" ? ", download its files" : ""}, reply and attach files, without an account. Nothing else in the dashboard is visible. Their reply appears in this record's comments and notifies the project manager.
            </p>
          </div>

          {made && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10 p-3 space-y-2">
              <p className="text-sm font-medium text-emerald-900 dark:text-emerald-200">Link for {made.recipient}. Copy it now: it won't be shown again.</p>
              <input readOnly value={made.url} onFocus={(e) => e.target.select()} className={`${input} font-mono text-xs`} aria-label="Share link" />
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => navigator.clipboard?.writeText(made.url).then(() => setCopied(true))} className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700">
                  {copied ? "Copied" : "Copy link"}
                </button>
                <a href={mailto} className="px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700">
                  Email it
                </a>
              </div>
            </div>
          )}

          <form onSubmit={submit} className="space-y-3">
            {error && <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">{error}</div>}
            <label className="block">
              <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Who is it for? <span className="text-red-600">*</span></span>
              <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Name and company, e.g. B. Carter (Example Civil)" className={input} />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Their email (optional)</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
              </label>
              <label className="block">
                <span className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Works for</span>
                <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={input}>
                  {[7, 14, 30, 60].map((d) => (
                    <option key={d} value={d}>{d} days</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="flex justify-end gap-3">
              <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700">Close</button>
              <button type="submit" disabled={busy} className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">{busy ? "Making link…" : "Make link"}</button>
            </div>
          </form>

          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">Links for this {entityType === "rfi" ? "RFI" : "defect"}</h3>
            {links.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">None yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-slate-700 text-sm">
                {links.map((l) => (
                  <li key={l.id} className="py-2 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-medium text-slate-800 dark:text-slate-100">{l.recipientName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        {l.state === "active" ? `Works until ${formatDate(l.expiresAt)}` : l.state === "expired" ? `Expired ${formatDate(l.expiresAt)}` : `Withdrawn by ${l.revokedByName}`}
                        {" · "}
                        {l.responseCount ? `${l.responseCount} repl${l.responseCount === 1 ? "y" : "ies"}` : l.lastUsedAt ? `Opened ${formatDate(l.lastUsedAt)}` : "Not opened yet"}
                        {" · "}made by {l.createdByName}
                      </div>
                    </div>
                    {l.state === "active" && (
                      <button type="button" onClick={() => revoke(l)} className="text-xs text-red-700 dark:text-red-400 hover:underline shrink-0">Withdraw</button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
