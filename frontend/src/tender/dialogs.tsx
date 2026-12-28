import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ContractPartyType,
  TenderAwardInput,
  TenderConflict,
  TenderContractInput,
  TenderCriterion,
  TenderPackage,
  TenderPackageInput,
  TenderPanelMember,
  TenderSubmission,
  TenderSubmissionInput,
} from "../types";
import { getUserOptions } from "../api";
import { formatCurrency } from "../format";
import { CONTRACT_FORM_SUGGESTIONS } from "../contractMeta";
import DateInput from "../components/DateInput";
import RichTextArea from "../components/RichTextArea";
import { Icon } from "../components/icons";
import { criteriaTotal, evaluate, todayIso } from "./evaluation";

export const INPUT = "w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm";
export const LABEL = "block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1";
const LINK = "text-sm text-blue-700 dark:text-blue-300 hover:underline";

// The frame of each dialog here: title, message, Cancel and Save.
export function TenderDialog({
  title,
  subtitle,
  save = "Save",
  wide,
  disabled,
  onClose,
  onSave,
  children,
}: {
  title: string;
  subtitle?: string;
  save?: string;
  wide?: boolean;
  disabled?: boolean;
  onClose: () => void;
  onSave: () => Promise<void>;
  children: ReactNode;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const top = useRef<HTMLDivElement>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save");
      setSaving(false);
      top.current?.scrollIntoView({ block: "nearest" });
    }
  }

  return createPortal(
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex items-center justify-center p-4 z-50 animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`bg-white dark:bg-slate-900 rounded-xl shadow-xl w-full ${wide ? "max-w-4xl" : "max-w-2xl"} max-h-[90vh] overflow-y-auto`}
      >
        <form onSubmit={submit} className="p-6 space-y-4">
          <div ref={top}>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>}
          </div>
          {error && (
            <div role="alert" className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">
              {error}
            </div>
          )}
          {children}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button type="submit" disabled={saving || disabled} className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
              {saving ? "Saving…" : save}
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}

const newId = () => Math.random().toString(36).slice(2, 10);

// A starting point to adjust, not a GVW rule.
const STARTER: Omit<TenderCriterion, "id">[] = [
  { name: "Price", weight: 40, fromPrice: true },
  { name: "Experience and past performance", weight: 20, fromPrice: false },
  { name: "Methodology and program", weight: 20, fromPrice: false },
  { name: "Safety, quality and environment", weight: 10, fromPrice: false },
  { name: "Local content and social benefits", weight: 10, fromPrice: false },
];

export function CriteriaDialog({
  pkg,
  others,
  scored,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  others: TenderPackage[]; // this project's other packages, to copy from
  scored: boolean;
  onClose: () => void;
  onSave: (data: Partial<TenderPackageInput>) => Promise<void>;
}) {
  const [rows, setRows] = useState<(Omit<TenderCriterion, "weight"> & { weight: string })[]>(pkg.criteria.map((c) => ({ ...c, weight: String(c.weight) })));
  const total = criteriaTotal(rows.map((r) => ({ weight: Number(r.weight) || 0 })));
  const start = (list: Omit<TenderCriterion, "id">[]) => setRows(list.map((c) => ({ name: c.name, fromPrice: c.fromPrice, weight: String(c.weight), id: newId() })));
  const change = (id: string, data: Partial<(typeof rows)[number]>) =>
    setRows(rows.map((r) => (r.id === id ? { ...r, ...data } : data.fromPrice ? { ...r, fromPrice: false } : r)));
  const copyable = others.filter((o) => o.criteria.length);

  return (
    <TenderDialog
      title="Evaluation criteria"
      subtitle={pkg.title}
      disabled={rows.length > 0 && total !== 100}
      onClose={onClose}
      onSave={() => onSave({ criteria: rows.map((r) => ({ ...r, name: r.name.trim(), weight: Number(r.weight) })) })}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Each tender is scored out of 10 on each criterion, and the weightings turn that into a score out of 100 and a rank.
      </p>
      {scored && (
        <p className="text-sm text-amber-800 dark:text-amber-300">Tenders have already been scored. Changing the weightings changes their totals and ranks.</p>
      )}
      {rows.length === 0 ? (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          <button type="button" className={LINK} onClick={() => start(STARTER)}>
            Start with a common set
          </button>
          {copyable.map((o) => (
            <button key={o.id} type="button" className={LINK} onClick={() => start(o.criteria)}>
              Copy from {o.packageNumber || o.title}
            </button>
          ))}
        </div>
      ) : (
        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2">
              <input
                required
                aria-label="Criterion"
                placeholder="Criterion"
                value={r.name}
                onChange={(e) => change(r.id, { name: e.target.value })}
                className={`${INPUT} flex-1 min-w-[12rem]`}
              />
              <span className="flex items-center gap-1 text-sm text-slate-600 dark:text-slate-300">
                <input
                  required
                  type="number"
                  min={0.5}
                  max={100}
                  step={0.5}
                  aria-label={`Weighting for ${r.name || "this criterion"}`}
                  value={r.weight}
                  onChange={(e) => change(r.id, { weight: e.target.value })}
                  className={`${INPUT} !w-20 text-right`}
                />
                %
              </span>
              <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
                <input type="checkbox" checked={r.fromPrice} onChange={(e) => change(r.id, { fromPrice: e.target.checked })} />
                Score from price
              </label>
              <button type="button" className="icon-btn" aria-label={`Remove ${r.name || "criterion"}`} title="Remove" onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>
                <Icon name="x" className="w-4 h-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-3">
        <button type="button" className={LINK} onClick={() => setRows([...rows, { id: newId(), name: "", weight: "", fromPrice: false }])}>
          + Add a criterion
        </button>
        {rows.length > 0 && (
          <span className={`text-sm font-medium ${total === 100 ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400"}`}>
            {total === 100 ? "Adds up to 100%" : `Adds up to ${total}%: it needs to be 100%`}
          </span>
        )}
      </div>
      {rows.some((r) => r.fromPrice) && (
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Scored from price: the lowest conforming price gets 10, and the others get the lowest price ÷ their price × 10.
        </p>
      )}
    </TenderDialog>
  );
}

const CONFLICT_LABELS: Record<TenderConflict, string> = {
  NOT_DECLARED: "Not declared yet",
  NONE: "No conflict",
  DECLARED: "Conflict declared",
};
export { CONFLICT_LABELS };

export function PanelDialog({ pkg, onClose, onSave }: { pkg: TenderPackage; onClose: () => void; onSave: (data: Partial<TenderPackageInput>) => Promise<void> }) {
  const blank = (): TenderPanelMember => ({ name: "", role: "", conflict: "NOT_DECLARED", note: "" });
  const [rows, setRows] = useState<TenderPanelMember[]>(pkg.panel.length ? pkg.panel : [blank()]);
  const [people, setPeople] = useState<string[]>([]);
  useEffect(() => {
    getUserOptions().then((u) => setPeople(u.map((x) => x.name))).catch(() => undefined);
  }, []);
  const change = (i: number, data: Partial<TenderPanelMember>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...data } : r)));
  return (
    <TenderDialog
      title="Evaluation panel"
      subtitle={pkg.title}
      wide
      onClose={onClose}
      onSave={() => onSave({ panel: rows.filter((r) => r.name.trim() || r.role.trim() || r.note.trim()) })}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">Who's evaluating the tenders, and whether each has declared any conflict of interest.</p>
      <datalist id="tender-panel-people">
        {people.map((p) => (
          <option key={p} value={p} />
        ))}
      </datalist>
      <ul className="space-y-3">
        {rows.map((r, i) => (
          <li key={i} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2 items-center">
            <input list="tender-panel-people" aria-label="Name" placeholder="Name" value={r.name} onChange={(e) => change(i, { name: e.target.value })} className={INPUT} />
            <input aria-label="Role" placeholder="Role, e.g. Chair" value={r.role} onChange={(e) => change(i, { role: e.target.value })} className={INPUT} />
            <select aria-label="Conflict of interest" value={r.conflict} onChange={(e) => change(i, { conflict: e.target.value as TenderConflict })} className={INPUT}>
              {(Object.keys(CONFLICT_LABELS) as TenderConflict[]).map((c) => (
                <option key={c} value={c}>
                  {CONFLICT_LABELS[c]}
                </option>
              ))}
            </select>
            <button type="button" className="icon-btn" aria-label={`Remove ${r.name || "this person"}`} title="Remove" onClick={() => setRows(rows.filter((_, n) => n !== i))}>
              <Icon name="x" className="w-4 h-4" />
            </button>
            {r.conflict === "DECLARED" && (
              <input
                aria-label="How the conflict is managed"
                placeholder="What it is and how it's being managed"
                value={r.note}
                onChange={(e) => change(i, { note: e.target.value })}
                className={`${INPUT} sm:col-span-3`}
              />
            )}
          </li>
        ))}
      </ul>
      <button type="button" className={LINK} onClick={() => setRows([...rows, blank()])}>
        + Add a person
      </button>
    </TenderDialog>
  );
}

// Every tender against every criterion, with the totals worked out as you type.
export function ScoresDialog({
  pkg,
  submissions,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  submissions: TenderSubmission[];
  onClose: () => void;
  onSave: (changes: { submission: TenderSubmission; data: Partial<TenderSubmissionInput> }[]) => Promise<void>;
}) {
  const tenders = submissions.filter((s) => s.stage === "SUBMITTED");
  const [typed, setTyped] = useState<Record<string, Record<string, string>>>({});
  const value = (s: TenderSubmission, c: TenderCriterion) => typed[s.id]?.[c.id] ?? s.scores[c.id]?.toString() ?? "";
  const live = evaluate(
    pkg,
    tenders.map((s) => {
      const scores = { ...s.scores };
      for (const [c, v] of Object.entries(typed[s.id] ?? {})) {
        if (v === "") delete scores[c];
        else scores[c] = Number(v);
      }
      return { ...s, scores };
    })
  );
  const row = (id: string) => live.find((r) => r.submission.id === id)!;
  return (
    <TenderDialog
      title="Score the tenders"
      subtitle={pkg.title}
      wide
      save="Save scores"
      onClose={onClose}
      onSave={() =>
        onSave(
          tenders.flatMap((submission) => {
            // Only what was changed, so someone else's scores are left alone.
            const scores: Record<string, number | null> = {};
            for (const [c, v] of Object.entries(typed[submission.id] ?? {})) {
              const next = v === "" ? null : Number(v);
              if (next !== (submission.scores[c] ?? null)) scores[c] = next;
            }
            return Object.keys(scores).length ? [{ submission, data: { scores } }] : [];
          })
        )
      }
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">The panel's agreed score for each, from 0 (not met) to 10 (excellent).</p>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-xs text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-700">
              <th className="py-2 pr-3 font-medium text-left">Criterion</th>
              {tenders.map((s) => (
                <th key={s.id} className="py-2 px-2 font-medium text-right min-w-[7rem]">
                  {s.tendererName}
                  {s.conforming === false && <span className="block font-normal text-red-700 dark:text-red-400">Non-conforming</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {pkg.criteria.map((c) => (
              <tr key={c.id}>
                <td className="py-2 pr-3 text-slate-800 dark:text-slate-200">
                  {c.name} <span className="text-xs text-slate-500 dark:text-slate-400">{c.weight}%</span>
                </td>
                {tenders.map((s) => (
                  <td key={s.id} className="py-1.5 px-2 text-right">
                    {c.fromPrice ? (
                      <span className="text-slate-700 dark:text-slate-300" title="Worked out from price">
                        {row(s.id).scores[c.id] ?? "No price"}
                      </span>
                    ) : (
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step="any"
                        aria-label={`${c.name}: ${s.tendererName}`}
                        value={value(s, c)}
                        onChange={(e) => setTyped({ ...typed, [s.id]: { ...typed[s.id], [c.id]: e.target.value } })}
                        className={`${INPUT} !w-20 text-right`}
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
            <tr className="font-semibold text-slate-900 dark:text-slate-100">
              <td className="py-2 pr-3">Weighted score out of 100</td>
              {tenders.map((s) => (
                <td key={s.id} className="py-2 px-2 text-right">
                  {row(s.id).total ?? <span className="font-normal text-xs text-slate-500 dark:text-slate-400">{`${row(s.id).scored} of ${pkg.criteria.length} scored`}</span>}
                </td>
              ))}
            </tr>
            <tr className="text-slate-700 dark:text-slate-300">
              <td className="py-2 pr-3">Rank</td>
              {tenders.map((s) => (
                <td key={s.id} className="py-2 px-2 text-right">
                  {row(s.id).rank ?? "—"}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
    </TenderDialog>
  );
}

// Who the panel recommends and why, for the evaluation report and the award.
export function RecommendDialog({
  pkg,
  submissions,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  submissions: TenderSubmission[];
  onClose: () => void;
  onSave: (recommended: string, reason: string | null) => Promise<void>;
}) {
  const rows = evaluate(pkg, submissions).filter((r) => r.submission.stage === "SUBMITTED");
  const [chosen, setChosen] = useState((rows.find((r) => r.submission.recommended) ?? rows.find((r) => r.rank === 1))?.submission.id ?? "");
  const [reason, setReason] = useState(pkg.recommendationReason ?? "");
  return (
    <TenderDialog title="Recommendation" subtitle={pkg.title} onClose={onClose} onSave={() => onSave(chosen, reason.trim() || null)}>
      <div>
        <label className={LABEL} htmlFor="recommend-who">
          Recommended tenderer
        </label>
        <select id="recommend-who" required value={chosen} onChange={(e) => setChosen(e.target.value)} className={INPUT}>
          <option value="">Choose a tenderer…</option>
          {rows.map((r) => (
            <option key={r.submission.id} value={r.submission.id}>
              {[r.submission.tendererName, r.submission.tenderPrice ? formatCurrency(r.submission.tenderPrice) : null, r.rank ? `ranked ${r.rank}` : null].filter(Boolean).join(" · ")}
            </option>
          ))}
        </select>
      </div>
      <div>
        <span className={LABEL}>Why this tenderer</span>
        <RichTextArea value={reason} onChange={(e) => setReason(e.target.value)} rows={4} placeholder="Shown at the top of the evaluation report" className={INPUT} />
      </div>
    </TenderDialog>
  );
}

export function InviteDialog({ pkg, existing, onClose, onSave }: { pkg: TenderPackage; existing: string[]; onClose: () => void; onSave: (names: string[]) => Promise<void> }) {
  const [text, setText] = useState("");
  const have = new Set(existing.map((n) => n.trim().toLowerCase()));
  const names = [...new Map(text.split("\n").map((n) => n.trim()).filter(Boolean).map((n) => [n.toLowerCase(), n])).values()].filter((n) => !have.has(n.toLowerCase()));
  return (
    <TenderDialog
      title="Invite tenderers"
      subtitle={pkg.title}
      save={names.length > 1 ? `Add ${names.length} tenderers` : "Add tenderer"}
      disabled={!names.length}
      onClose={onClose}
      onSave={() => onSave(names)}
    >
      <label className={LABEL} htmlFor="invite-names">
        Companies invited, one per line
      </label>
      <textarea id="invite-names" autoFocus rows={5} value={text} onChange={(e) => setText(e.target.value)} className={INPUT} />
      <p className="text-xs text-slate-500 dark:text-slate-400">They're listed as invited. When a tender comes in, edit that row and add its price. This doesn't send anything to them.</p>
    </TenderDialog>
  );
}

const NO_CONTRACT: TenderContractInput = {
  partyType: "CONTRACTOR",
  contractNumber: "",
  contractForm: "",
  poNumber: "",
  contingency: "",
  provisionalItemsValue: "",
  approvalDocRef: "",
};

function ContractFields({ value, onChange }: { value: TenderContractInput; onChange: (v: TenderContractInput) => void }) {
  const set = (data: Partial<TenderContractInput>) => onChange({ ...value, ...data });
  const field = (key: keyof TenderContractInput, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className="min-w-0">
      <label className={LABEL} htmlFor={`tender-contract-${key}`}>
        {label}
      </label>
      <input id={`tender-contract-${key}`} value={value[key]} onChange={(e) => set({ [key]: e.target.value })} className={INPUT} {...props} />
    </div>
  );
  const money = { type: "number", min: 0, step: "0.01" };
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <div className="min-w-0">
        <label className={LABEL} htmlFor="tender-contract-type">
          Contract type
        </label>
        <select id="tender-contract-type" value={value.partyType} onChange={(e) => set({ partyType: e.target.value as ContractPartyType })} className={INPUT}>
          <option value="CONTRACTOR">Contractor</option>
          <option value="CONSULTANT">Consultant</option>
        </select>
      </div>
      {field("contractForm", "Form of contract", { list: "tender-contract-forms", placeholder: "Optional" })}
      <datalist id="tender-contract-forms">
        {CONTRACT_FORM_SUGGESTIONS.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
      {field("contractNumber", "Contract number", { placeholder: "Optional" })}
      {field("poNumber", "PO number", { placeholder: "Optional" })}
      {field("provisionalItemsValue", "Provisional items ($, excl. GST)", { ...money, placeholder: "Optional" })}
      {field("contingency", "Contingency ($, excl. GST)", { ...money, placeholder: "Optional" })}
      <div className="sm:col-span-2">{field("approvalDocRef", "Award approval (TRIM reference)", { placeholder: "Tender assessment report or Board paper" })}</div>
    </div>
  );
}

export function AwardDialog({
  pkg,
  submissions,
  hasContract,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  submissions: TenderSubmission[];
  hasContract: (tendererName: string) => boolean;
  onClose: () => void;
  onSave: (data: TenderAwardInput) => Promise<void>;
}) {
  const rows = evaluate(pkg, submissions).filter((r) => r.submission.stage === "SUBMITTED");
  const first = rows.find((r) => r.submission.recommended) ?? rows.find((r) => r.rank === 1) ?? (rows.length === 1 ? rows[0] : undefined);
  const [submissionId, setSubmissionId] = useState(first?.submission.id ?? "");
  const [name, setName] = useState(pkg.awardedTo ?? "");
  const [value, setValue] = useState(String(first?.submission.tenderPrice ?? pkg.awardedValue ?? ""));
  const [date, setDate] = useState(todayIso());
  const [reason, setReason] = useState(pkg.recommendationReason ?? "");
  const chosen = rows.find((r) => r.submission.id === submissionId);
  const tenderer = chosen?.submission.tendererName ?? name;
  const already = !!tenderer.trim() && hasContract(tenderer);
  // Unless one is there already; then only if they tick it.
  const [ticked, setAddContract] = useState<boolean | null>(null);
  const addContract = ticked ?? !already;
  const [contract, setContract] = useState(NO_CONTRACT);
  const recommended = rows.filter((r) => r.submission.recommended);
  const other = chosen && recommended.length > 0 && !chosen.submission.recommended;

  return (
    <TenderDialog
      title="Award this tender"
      subtitle={pkg.title}
      save="Award"
      onClose={onClose}
      onSave={() =>
        onSave({
          submissionId: submissionId || null,
          tendererName: tenderer,
          awardedValue: value,
          dateAwarded: date,
          recommendationReason: reason,
          contract: addContract ? contract : null,
        })
      }
    >
      <div>
        <label className={LABEL} htmlFor="award-to">
          Award to
        </label>
        {rows.length ? (
          <select
            id="award-to"
            required
            value={submissionId}
            onChange={(e) => {
              setSubmissionId(e.target.value);
              setValue(String(rows.find((r) => r.submission.id === e.target.value)?.submission.tenderPrice ?? ""));
            }}
            className={INPUT}
          >
            <option value="">Choose a tenderer…</option>
            {rows.map((r) => (
              <option key={r.submission.id} value={r.submission.id}>
                {[
                  r.submission.tendererName,
                  r.submission.tenderPrice ? formatCurrency(r.submission.tenderPrice) : null,
                  r.rank ? `ranked ${r.rank}` : null,
                  r.submission.recommended ? "recommended" : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </option>
            ))}
          </select>
        ) : (
          <input id="award-to" required value={name} onChange={(e) => setName(e.target.value)} className={INPUT} />
        )}
        {other && (
          <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">The panel recommended {recommended.map((r) => r.submission.tendererName).join(" and ")}.</p>
        )}
        {chosen?.submission.conforming === false && <p className="mt-1 text-xs text-amber-800 dark:text-amber-300">This tender is marked as non-conforming.</p>}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className={LABEL} htmlFor="award-value">
            Awarded value ($, excl. GST)
          </label>
          <input id="award-value" type="number" min={0} step="0.01" value={value} onChange={(e) => setValue(e.target.value)} className={INPUT} />
        </div>
        <div>
          <span className={LABEL}>Date awarded</span>
          <DateInput required aria-label="Date awarded" value={date} onChange={(e) => setDate(e.target.value)} className={INPUT} />
        </div>
      </div>
      <div>
        <span className={LABEL}>Why this tenderer</span>
        <RichTextArea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Shown in the evaluation report" className={INPUT} />
      </div>
        <div className="rounded-lg border border-slate-200 dark:border-slate-700 p-4 space-y-4">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
            <input type="checkbox" checked={addContract} onChange={(e) => setAddContract(e.target.checked)} className="h-4 w-4" />
            Add the contract record under Budget &amp; Contract
          </label>
          {already && <p className="text-xs text-slate-600 dark:text-slate-300">This project already has a contract record for {tenderer}. Tick this only if the award needs its own.</p>}
          {addContract && <ContractFields value={contract} onChange={setContract} />}
        </div>
    </TenderDialog>
  );
}

export function ContractDialog({ pkg, onClose, onSave }: { pkg: TenderPackage; onClose: () => void; onSave: (data: TenderContractInput) => Promise<void> }) {
  const [contract, setContract] = useState(NO_CONTRACT);
  return (
    <TenderDialog
      title="Add the contract record"
      subtitle={`${pkg.awardedTo}${pkg.awardedValue !== null ? ` · ${formatCurrency(pkg.awardedValue)}` : ""}`}
      save="Add contract"
      onClose={onClose}
      onSave={() => onSave(contract)}
    >
      <ContractFields value={contract} onChange={setContract} />
    </TenderDialog>
  );
}
