import { useEffect, useState } from "react";
import { useParams } from "react-router";
import gvwLogo from "../assets/gvw-logo.webp";
import SharedRecordView from "../share/SharedRecordView";
import { getSharedRecord, respondToShared, SharedLinkRecord } from "../share/api";

// What a contractor sees when they open a share link (5.3): one RFI or
// defect, its files, earlier replies, and a form to respond. No account,
// no dashboard around it.
export default function SharedRecordPage() {
  const { token = "" } = useParams<{ token: string }>();
  const [record, setRecord] = useState<SharedLinkRecord | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    getSharedRecord(token)
      .then(setRecord)
      .catch((e) => setError(e instanceof Error ? e.message : "This link can't be opened."));
  useEffect(() => {
    document.title = "GVW: respond to a request";
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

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
            <SharedRecordView
              record={record}
              subtitle={
                <>
                  Shared with {record.recipientName}
                  {record.contact && <> by {record.contact}</>} · link works until {new Date(record.expiresAt).toLocaleDateString("en-AU")}
                </>
              }
              fileHref={(id) => `/api/share/${token}/files/${id}`}
              onRespond={async (form) => {
                const r = await respondToShared(token, form);
                await load();
                return r;
              }}
            />
            <p className="text-xs text-slate-500 dark:text-slate-400 text-center">This page shows only the item shared with you. Keep the link to yourself: anyone with it can respond.</p>
          </>
        )}
      </main>
    </div>
  );
}
