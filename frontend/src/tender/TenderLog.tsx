import { useState } from "react";
import { TenderLogEntry, TenderLogInput, TenderLogKind, TenderPackage } from "../types";
import { formatDate } from "../format";
import { useConfirm } from "../confirm/ConfirmContext";
import DateInput from "../components/DateInput";
import { Icon } from "../components/icons";
import { INPUT, LABEL, TenderDialog } from "./dialogs";
import { todayIso } from "./evaluation";

export interface TenderLogActions {
  onAddLog: (pkg: TenderPackage, data: TenderLogInput) => Promise<void>;
  onUpdateLog: (entry: TenderLogEntry, data: Partial<TenderLogInput>) => Promise<void>;
  onDeleteLog: (entry: TenderLogEntry) => Promise<void>;
}

// A package's tenderer questions and addenda.
export default function TenderLog({ pkg, entries, onAddLog, onUpdateLog, onDeleteLog }: { pkg: TenderPackage; entries: TenderLogEntry[] } & TenderLogActions) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<{ kind: TenderLogKind; entry: TenderLogEntry | null } | null>(null);
  const waiting = entries.filter((e) => e.kind === "QUERY" && !e.responseDate).length;
  return (
    <div>
      <div className="flex items-center gap-3 flex-wrap mb-1">
        <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Queries and addenda</span>
        {waiting > 0 && <span className="text-xs text-amber-700 dark:text-amber-400">{waiting} to answer</span>}
        {(["QUERY", "ADDENDUM"] as const).map((kind) => (
          <button key={kind} data-edit type="button" onClick={() => setEditing({ kind, entry: null })} className="text-xs text-blue-700 dark:text-blue-300 hover:underline">
            + {kind === "QUERY" ? "Query" : "Addendum"}
          </button>
        ))}
      </div>
      {entries.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">None recorded.</p>
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {entries.map((e) => (
            <li key={e.id} className="py-2 flex items-start justify-between gap-3 text-sm">
              <div className="min-w-0">
                <div className="text-slate-900 dark:text-slate-100">
                  <span className="text-xs text-slate-500 dark:text-slate-400 mr-2">{[e.kind === "QUERY" ? "Query" : "Addendum", e.reference].filter(Boolean).join(" ")}</span>
                  {e.subject}
                </div>
                {e.detail && <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line">{e.detail}</p>}
                {e.response && <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-line">Answer: {e.response}</p>}
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {e.kind === "QUERY" ? `Asked ${formatDate(e.date)}${e.raisedBy ? ` by ${e.raisedBy}` : ""}` : `Issued ${formatDate(e.date)}`}
                  {e.kind === "QUERY" &&
                    (e.responseDate ? ` · answered ${formatDate(e.responseDate)}` : <span className="text-amber-700 dark:text-amber-400"> · not answered yet</span>)}
                </div>
              </div>
              <div className="flex shrink-0">
                <button type="button" onClick={() => setEditing({ kind: e.kind, entry: e })} className="icon-btn" title="Edit" aria-label="Edit">
                  <Icon name="edit" className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    if (await confirm(`Delete "${e.subject}"?`)) await onDeleteLog(e);
                  }}
                  className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                  title="Delete"
                  aria-label="Delete"
                >
                  <Icon name="trash" className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {editing && (
        <EntryDialog
          pkg={pkg}
          kind={editing.kind}
          entry={editing.entry}
          next={entries.filter((e) => e.kind === editing.kind).length + 1}
          onClose={() => setEditing(null)}
          onSave={(data) => (editing.entry ? onUpdateLog(editing.entry, data) : onAddLog(pkg, data))}
        />
      )}
    </div>
  );
}

function EntryDialog({
  pkg,
  kind,
  entry,
  next,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  kind: TenderLogKind;
  entry: TenderLogEntry | null;
  next: number;
  onClose: () => void;
  onSave: (data: TenderLogInput) => Promise<void>;
}) {
  const query = kind === "QUERY";
  const [reference, setReference] = useState(entry ? entry.reference ?? "" : String(next));
  const [subject, setSubject] = useState(entry?.subject ?? "");
  const [detail, setDetail] = useState(entry?.detail ?? "");
  const [raisedBy, setRaisedBy] = useState(entry?.raisedBy ?? "");
  const [date, setDate] = useState(entry?.date.slice(0, 10) ?? todayIso());
  const [response, setResponse] = useState(entry?.response ?? "");
  const [responseDate, setResponseDate] = useState(entry?.responseDate?.slice(0, 10) ?? "");
  const word = query ? "query" : "addendum";
  return (
    <TenderDialog
      title={entry ? `Edit ${word}` : `New ${word}`}
      subtitle={pkg.title}
      onClose={onClose}
      onSave={() => {
        const iso = (d: string) => (d ? new Date(d).toISOString() : null);
        return onSave({
          kind,
          reference: reference.trim() || null,
          subject: subject.trim(),
          detail: detail.trim() || null,
          raisedBy: query ? raisedBy.trim() || null : null,
          date: iso(date)!,
          response: query ? response.trim() || null : null,
          // An answer without a date was given today.
          responseDate: query ? iso(responseDate || (response.trim() ? todayIso() : "")) : null,
        });
      }}
    >
      <div className="grid grid-cols-1 sm:grid-cols-[6rem_1fr_10rem] gap-4">
        <div>
          <label className={LABEL} htmlFor="log-ref">Number</label>
          <input id="log-ref" value={reference} onChange={(e) => setReference(e.target.value)} className={INPUT} />
        </div>
        <div className="min-w-0">
          <label className={LABEL} htmlFor="log-subject">{query ? "Question" : "What it changes"}</label>
          <input id="log-subject" required value={subject} onChange={(e) => setSubject(e.target.value)} className={INPUT} />
        </div>
        <div>
          <span className={LABEL}>{query ? "Date asked" : "Date issued"}</span>
          <DateInput required aria-label={query ? "Date asked" : "Date issued"} value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
        </div>
      </div>
      <div>
        <label className={LABEL} htmlFor="log-detail">Details</label>
        <textarea id="log-detail" rows={2} value={detail} onChange={(e) => setDetail(e.target.value)} className={INPUT} placeholder="Optional" />
      </div>
      {query && (
        <>
          <div>
            <label className={LABEL} htmlFor="log-by">Asked by</label>
            <input id="log-by" value={raisedBy} onChange={(e) => setRaisedBy(e.target.value)} className={INPUT} placeholder="Tenderer (optional)" />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-[1fr_10rem] gap-4">
            <div>
              <label className={LABEL} htmlFor="log-answer">Answer</label>
              <textarea id="log-answer" rows={2} value={response} onChange={(e) => setResponse(e.target.value)} className={INPUT} placeholder="e.g. See Addendum 2" />
            </div>
            <div>
              <span className={LABEL}>Date answered</span>
              <DateInput aria-label="Date answered" value={responseDate} onChange={(e) => setResponseDate(e.target.value)} className={INPUT} />
            </div>
          </div>
        </>
      )}
    </TenderDialog>
  );
}
