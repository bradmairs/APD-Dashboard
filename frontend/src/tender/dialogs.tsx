import { FormEvent, ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ApprovalRequest,
  ContractPartyType,
  TenderAwardInput,
  TenderConflict,
  TenderContractInput,
  TenderCriterion,
  TenderPackage,
  TenderPackageInput,
  TenderPanelMember,
  TenderPanelScores,
  TenderSubmission,
  TenderSubmissionInput,
  UserOption,
} from "../types";
import { getTenderDefaults, getUserOptions } from "../api";
import { formatCurrency, formatDate } from "../format";
import { CONTRACT_FORM_SUGGESTIONS } from "../contractMeta";
import DateInput from "../components/DateInput";
import RichTextArea from "../components/RichTextArea";
import { Icon } from "../components/icons";
import { awardState, criteriaTotal, evaluate, panelOf, todayIso } from "./evaluation";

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

type CriterionRow = Omit<TenderCriterion, "weight"> & { weight: string };
export const toCriterionRows = (list: TenderCriterion[]): CriterionRow[] => list.map((c) => ({ ...c, weight: String(c.weight) }));
export const fromCriterionRows = (rows: CriterionRow[]): TenderCriterion[] => rows.map((r) => ({ ...r, name: r.name.trim(), weight: Number(r.weight) }));
export const rowsTotal = (rows: CriterionRow[]) => criteriaTotal(rows.map((r) => ({ weight: Number(r.weight) || 0 })));

// The list of criteria and weightings, here and in Admin settings.
export function CriteriaEditor({ rows, setRows }: { rows: CriterionRow[]; setRows: (rows: CriterionRow[]) => void }) {
  const total = rowsTotal(rows);
  const change = (id: string, data: Partial<CriterionRow>) =>
    setRows(rows.map((r) => (r.id === id ? { ...r, ...data } : data.fromPrice ? { ...r, fromPrice: false } : r)));
  return (
    <>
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
          Scored from price: the lowest conforming price gets 10, and the others get the lowest price ÷ their price × 10. Untick it to score price by hand.
        </p>
      )}
    </>
  );
}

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
  const [rows, setRows] = useState(toCriterionRows(pkg.criteria));
  const [starter, setStarter] = useState<TenderCriterion[]>([]);
  useEffect(() => {
    getTenderDefaults().then((d) => setStarter(d.criteria)).catch(() => undefined);
  }, []);
  const start = (list: TenderCriterion[]) => setRows(toCriterionRows(list.map((c) => ({ ...c, id: newId() }))));
  const copyable = others.filter((o) => o.criteria.length);

  return (
    <TenderDialog
      title="Evaluation criteria"
      subtitle={pkg.title}
      disabled={rows.length > 0 && rowsTotal(rows) !== 100}
      onClose={onClose}
      onSave={() => onSave({ criteria: fromCriterionRows(rows) })}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Each tender is scored out of 10 on each criterion, and the weightings turn that into a score out of 100 and a rank.
      </p>
      {scored && (
        <p className="text-sm text-amber-800 dark:text-amber-300">Tenders have already been scored. Changing the weightings changes their totals and ranks.</p>
      )}
      {rows.length === 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {starter.length > 0 && (
            <button type="button" className={LINK} onClick={() => start(starter)}>
              Start with a common set
            </button>
          )}
          {copyable.map((o) => (
            <button key={o.id} type="button" className={LINK} onClick={() => start(o.criteria)}>
              Copy from {o.packageNumber || o.title}
            </button>
          ))}
        </div>
      )}
      <CriteriaEditor rows={rows} setRows={setRows} />
    </TenderDialog>
  );
}

const CONFLICT_LABELS: Record<TenderConflict, string> = {
  NOT_DECLARED: "Not declared yet",
  NONE: "No conflict",
  DECLARED: "Conflict declared",
};
export { CONFLICT_LABELS };

type Member = Required<TenderPanelMember>;

export function PanelDialog({ pkg, onClose, onSave }: { pkg: TenderPackage; onClose: () => void; onSave: (data: Partial<TenderPackageInput>) => Promise<void> }) {
  const blank = (): Member => ({ id: newId(), name: "", userId: null, scoring: true, role: "", conflict: "NOT_DECLARED", note: "" });
  const [rows, setRows] = useState<Member[]>(pkg.panel.length ? panelOf(pkg.panel) : [blank()]);
  const [people, setPeople] = useState<UserOption[] | null>(null);
  useEffect(() => {
    getUserOptions().then(setPeople).catch(() => undefined);
  }, []);
  // The account behind a name, so only they can enter their scores. Left as it
  // was when the names can't be loaded.
  const accountOf = (m: Member) => (people ? people.find((p) => p.name.toLowerCase() === m.name.trim().toLowerCase())?.id ?? null : m.userId);
  const change = (i: number, data: Partial<Member>) => setRows(rows.map((r, n) => (n === i ? { ...r, ...data } : r)));
  return (
    <TenderDialog
      title="Evaluation panel"
      subtitle={pkg.title}
      wide
      onClose={onClose}
      onSave={() => onSave({ panel: rows.filter((r) => r.name.trim() || r.role.trim() || r.note.trim()).map((r) => ({ ...r, userId: accountOf(r) })) })}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">Who's evaluating the tenders, and whether each has declared any conflict of interest. Untick Scores for anyone who only advises. People with an account enter
        their own scores; you can enter them for anyone else.
      </p>
      <datalist id="tender-panel-people">
        {people?.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
      <ul className="space-y-3">
        {rows.map((r, i) => (
          <li key={r.id} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto_auto] gap-2 items-center">
            <input list="tender-panel-people" aria-label="Name" placeholder="Name" value={r.name} onChange={(e) => change(i, { name: e.target.value })} className={INPUT} />
            <input aria-label="Role" placeholder="Role, e.g. Chair" value={r.role} onChange={(e) => change(i, { role: e.target.value })} className={INPUT} />
            <select aria-label="Conflict of interest" value={r.conflict} onChange={(e) => change(i, { conflict: e.target.value as TenderConflict })} className={INPUT}>
              {(Object.keys(CONFLICT_LABELS) as TenderConflict[]).map((c) => (
                <option key={c} value={c}>
                  {CONFLICT_LABELS[c]}
                </option>
              ))}
            </select>
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-sm text-slate-700 dark:text-slate-300">
                <input type="checkbox" checked={r.scoring} onChange={(e) => change(i, { scoring: e.target.checked })} />
                Scores
              </label>
              <button type="button" className="icon-btn" aria-label={`Remove ${r.name || "this person"}`} title="Remove" onClick={() => setRows(rows.filter((_, n) => n !== i))}>
                <Icon name="x" className="w-4 h-4" />
              </button>
            </div>
            {r.conflict === "DECLARED" && (
              <input
                aria-label="How the conflict is managed"
                placeholder="What it is and how it's being managed"
                value={r.note}
                onChange={(e) => change(i, { note: e.target.value })}
                className={`${INPUT} sm:col-span-4`}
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

type Typed = Record<string, Record<string, string>>; // by tender, then criterion

// Only what was changed, so someone else's scores are left alone.
function changedScores(tenders: TenderSubmission[], typed: Typed) {
  const out: Record<string, Record<string, number | null>> = {};
  for (const t of tenders) {
    for (const [c, v] of Object.entries(typed[t.id] ?? {})) {
      const next = v === "" ? null : Number(v);
      if (next !== (t.scores[c] ?? null)) (out[t.id] ??= {})[c] = next;
    }
  }
  return out;
}

// Every tender against every criterion, with the totals worked out as you type.
function ScoreTable({
  pkg,
  tenders,
  typed,
  setTyped,
  under,
}: {
  pkg: TenderPackage;
  tenders: TenderSubmission[];
  typed: Typed;
  setTyped: (typed: Typed) => void;
  under?: (tender: TenderSubmission, criterion: TenderCriterion) => ReactNode;
}) {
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
            <tr key={c.id} className="align-top">
              <td className="py-3 pr-3 text-slate-800 dark:text-slate-200">
                {c.name} <span className="text-xs text-slate-500 dark:text-slate-400">{c.weight}%</span>
              </td>
              {tenders.map((s) => (
                <td key={s.id} className="py-1.5 px-2 text-right">
                  {c.fromPrice ? (
                    <span className="inline-block py-1.5 text-slate-700 dark:text-slate-300" title="Worked out from price">
                      {row(s.id).scores[c.id] ?? "No price"}
                    </span>
                  ) : (
                    <>
                      <input
                        type="number"
                        min={0}
                        max={10}
                        step="any"
                        aria-label={`${c.name}: ${s.tendererName}`}
                        value={typed[s.id]?.[c.id] ?? s.scores[c.id]?.toString() ?? ""}
                        onChange={(e) => setTyped({ ...typed, [s.id]: { ...typed[s.id], [c.id]: e.target.value } })}
                        className={`${INPUT} !w-20 text-right`}
                      />
                      {under?.(s, c)}
                    </>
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
  );
}

const average = (n: number[]) => Math.round((n.reduce((a, b) => a + b, 0) / n.length) * 100) / 100;

// The final scores: agreed by the panel, with what each member gave shown
// under each one.
export function ScoresDialog({
  pkg,
  submissions,
  panelScores,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  submissions: TenderSubmission[];
  panelScores?: TenderPanelScores;
  onClose: () => void;
  onSave: (changes: { submission: TenderSubmission; data: Partial<TenderSubmissionInput> }[]) => Promise<void>;
}) {
  const tenders = submissions.filter((s) => s.stage === "SUBMITTED");
  const [typed, setTyped] = useState<Typed>({});
  const panel = panelOf(pkg.panel).filter((m) => m.scoring);
  const hidden = !!panelScores?.hidden;
  const given = (t: TenderSubmission, c: TenderCriterion) =>
    hidden
      ? []
      : panel.flatMap((m) => {
          const score = panelScores?.scores.find((r) => r.memberId === m.id && r.tenderSubmissionId === t.id)?.scores[c.id];
          return score === undefined ? [] : [{ name: m.name, score }];
        });
  const byHand = pkg.criteria.filter((c) => !c.fromPrice);
  // Blank boxes that at least one member has scored.
  const blanks = tenders.flatMap((t) =>
    byHand.filter((c) => (typed[t.id]?.[c.id] ?? t.scores[c.id]?.toString() ?? "") === "" && given(t, c).length > 0).map((c) => ({ t, c }))
  );
  const waiting = panel.filter((m) => panelScores?.toScore.includes(m.id)).map((m) => m.name);

  return (
    <TenderDialog
      title={panel.length ? "Agree the final scores" : "Score the tenders"}
      subtitle={pkg.title}
      wide
      save="Save scores"
      onClose={onClose}
      onSave={() => {
        const changes = changedScores(tenders, typed);
        return onSave(tenders.filter((t) => changes[t.id]).map((submission) => ({ submission, data: { scores: changes[submission.id] } })));
      }}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">
        The panel's agreed score for each, from 0 (not met) to 10 (excellent).
        {panel.length > 0 && !hidden && " What each member gave is underneath."}
      </p>
      {hidden ? (
        <p className="text-sm text-amber-800 dark:text-amber-300">The other members' scores show here once you've finished your own under Panel scores.</p>
      ) : (
        waiting.length > 0 && <p className="text-sm text-amber-800 dark:text-amber-300">Still to finish scoring: {waiting.join(", ")}.</p>
      )}
      {blanks.length > 0 && (
        <button
          type="button"
          className={LINK}
          onClick={() => {
            const next = { ...typed };
            for (const { t, c } of blanks) next[t.id] = { ...next[t.id], [c.id]: String(average(given(t, c).map((g) => g.score))) };
            setTyped(next);
          }}
        >
          Fill the blanks with the panel's average
        </button>
      )}
      <ScoreTable
        pkg={pkg}
        tenders={tenders}
        typed={typed}
        setTyped={setTyped}
        under={(t, c) => {
          const g = given(t, c);
          return g.length ? (
            <span className="block mt-1 text-[11px] leading-4 text-slate-600 dark:text-slate-300">
              {g.map((x) => (
                <span key={x.name} className="block">
                  {x.name} {x.score}
                </span>
              ))}
              {g.length > 1 && <span className="block font-medium">Average {average(g.map((x) => x.score))}</span>}
            </span>
          ) : null;
        }}
      />
    </TenderDialog>
  );
}

// One panel member's own scores. People with an account enter their own;
// anyone can enter them for a member without one.
export function PanelScoresDialog({
  pkg,
  submissions,
  panelScores,
  user,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  submissions: TenderSubmission[];
  panelScores?: TenderPanelScores;
  user: { id: string; role: string };
  onClose: () => void;
  onSave: (memberId: string, scores: Record<string, Record<string, number | null>>) => Promise<void>;
}) {
  const panel = panelOf(pkg.panel).filter((m) => m.scoring);
  const left = (id: string) => !!panelScores?.toScore.includes(id);
  const can = panel.filter((m) => !m.userId || m.userId === user.id || user.role === "ADMIN");
  const [memberId, setMemberId] = useState((can.find((m) => m.userId === user.id) ?? can.find((m) => left(m.id)) ?? can[0])?.id ?? "");
  // Kept for each member, so switching between them loses nothing.
  const [typed, setTyped] = useState<Record<string, Typed>>({});
  const as = (id: string) =>
    submissions
      .filter((s) => s.stage === "SUBMITTED")
      .map((s) => ({ ...s, scores: panelScores?.scores.find((r) => r.memberId === id && r.tenderSubmissionId === s.id)?.scores ?? {} }));
  // Someone else's scores, held back until yours are in: they can't be edited blind.
  const heldBack = !!panelScores?.hidden && !!memberId && panel.find((m) => m.id === memberId)?.userId !== user.id;

  return (
    <TenderDialog
      title="Panel scores"
      subtitle={pkg.title}
      wide
      save="Save scores"
      disabled={!can.length}
      onClose={onClose}
      onSave={async () => {
        for (const m of can) {
          const changes = changedScores(as(m.id), typed[m.id] ?? {});
          if (Object.keys(changes).length) await onSave(m.id, changes);
        }
      }}
    >
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Each member scores on their own, from 0 (not met) to 10 (excellent). Then the panel agrees the final scores.
      </p>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
        {panel.map((m) => (
          <li key={m.id} className={`inline-flex items-center gap-1 ${left(m.id) ? "text-slate-600 dark:text-slate-300" : "text-emerald-700 dark:text-emerald-400"}`}>
            <Icon name={left(m.id) ? "clock" : "checkCircle"} className="w-3.5 h-3.5" />
            {m.name}: {left(m.id) ? "not finished" : "finished"}
          </li>
        ))}
      </ul>
      {can.length === 0 ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">Everyone who scores these tenders has an account, so they enter their own.</p>
      ) : (
        <>
          {(can.length > 1 || can[0].userId !== user.id) && (
            <div>
              <label className={LABEL} htmlFor="panel-score-member">
                Scores from
              </label>
              <select id="panel-score-member" value={memberId} onChange={(e) => setMemberId(e.target.value)} className={`${INPUT} sm:!w-72`}>
                {can.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name}
                    {m.userId === user.id ? " (you)" : ""}
                  </option>
                ))}
              </select>
            </div>
          )}
          {heldBack && (
            <p className="text-sm text-amber-800 dark:text-amber-300">Finish your own scores first to see any already entered here. What you type replaces them.</p>
          )}
          <ScoreTable pkg={pkg} tenders={as(memberId)} typed={typed[memberId] ?? {}} setTyped={(t) => setTyped({ ...typed, [memberId]: t })} />
        </>
      )}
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

function ContractFields({ value, hideApproval, onChange }: { value: TenderContractInput; hideApproval?: boolean; onChange: (v: TenderContractInput) => void }) {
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
      {!hideApproval && <div className="sm:col-span-2">{field("approvalDocRef", "Award approval (TRIM reference)", { placeholder: "Tender assessment report or Board paper" })}</div>}
    </div>
  );
}

export function AwardDialog({
  pkg,
  submissions,
  approval,
  hasContract,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  submissions: TenderSubmission[];
  approval: ApprovalRequest | null;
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
  const [approvalRef, setApprovalRef] = useState("");
  const state = awardState(approval, submissionId || null, value === "" ? null : Number(value));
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
          approvalRef: state === "approved" ? null : approvalRef.trim(),
          contract: addContract ? contract : null,
        })
      }
    >
      {state === "approved" ? (
        <p className="flex items-center gap-1.5 text-sm text-emerald-700 dark:text-emerald-400">
          <Icon name="checkCircle" className="w-4 h-4 shrink-0" />
          Approved by {approval!.approverName}
          {approval!.decidedAt && ` on ${formatDate(approval!.decidedAt)}`}, up to {formatCurrency(approval!.amount)}
        </p>
      ) : (
        <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 p-4 space-y-3">
          <p className="text-sm text-amber-900 dark:text-amber-200">
            {state === "none" && "This award hasn't been approved yet. Cancel and press Request approval beside the recommendation."}
            {state === "waiting" && `This award is waiting on ${approval!.approverName}'s approval.`}
            {state === "rejected" && `${approval!.approverName} didn't approve this award${approval!.decisionComment ? `: “${approval!.decisionComment}”` : "."}`}
            {state === "changed" && `${approval!.approverName} approved ${approval!.entityLabel.replace(/^.* to /, "")} up to ${formatCurrency(approval!.amount)}, not this. Cancel and ask again.`}
          </p>
          <div>
            <label className={LABEL} htmlFor="award-approval">
              Approved another way? Enter the reference
            </label>
            <input id="award-approval" required value={approvalRef} onChange={(e) => setApprovalRef(e.target.value)} placeholder="TRIM reference, memo or Board paper" className={INPUT} />
          </div>
        </div>
      )}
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
          {addContract && <ContractFields hideApproval={state !== "approved"} value={contract} onChange={setContract} />}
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
