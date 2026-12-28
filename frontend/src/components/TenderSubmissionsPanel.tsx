import { FormEvent, useState } from "react";
import { Link } from "react-router";
import FormattedText from "./FormattedText";
import RichTextArea from "./RichTextArea";
import {
  ContractRecord,
  TenderContractInput,
  TenderPackage,
  TenderPackageInput,
  TenderPanelScores,
  TenderStage,
  TenderSubmission,
  TenderSubmissionInput,
} from "../types";
import { awardApproval, awardState, contractFor, difference, evaluate, notYetTold, panelOf, todayIso } from "../tender/evaluation";
import { ContractDialog, CriteriaDialog, InviteDialog, PanelDialog, PanelScoresDialog, RecommendDialog, ScoresDialog } from "../tender/dialogs";
import ExportCsvButton from "./ExportCsvButton";
import { formatCurrency, formatDate } from "../format";
import { TENDER_STATUS_COLORS, TENDER_STATUS_LABELS } from "../tenderMeta";
import ApprovalControl from "../approvals/ApprovalControl";
import { useProjectApprovals } from "../approvals/useApprovals";
import { useAuth } from "../auth/AuthContext";
import { useConfirm } from "../confirm/ConfirmContext";
import EmptyState from "./EmptyState";
import { Icon } from "./icons";
import DateInput from "./DateInput";

const INPUT_CLASS =
  "w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm";
const LABEL_CLASS = "block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1";

const STAGES: [TenderStage, string][] = [
  ["SUBMITTED", "Tender received"],
  ["INVITED", "Invited"],
  ["DECLINED", "Declined"],
];
const ACTION =
  "rounded border border-slate-300 dark:border-slate-600 px-2.5 py-1 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 whitespace-nowrap";

interface Props {
  contracts: ContractRecord[];
  onUpdatePackage: (tenderPackage: TenderPackage, data: Partial<TenderPackageInput>) => Promise<void>;
  onInvite: (tenderPackage: TenderPackage, names: string[]) => Promise<void>;
  onUpdateMany: (changes: { submission: TenderSubmission; data: Partial<TenderSubmissionInput> }[]) => Promise<void>;
  onAward: (tenderPackage: TenderPackage) => void;
  onAddContract: (tenderPackage: TenderPackage, data: TenderContractInput) => Promise<void>;
  panelScores: TenderPanelScores[];
  onPanelScores: (tenderPackage: TenderPackage, memberId: string, scores: Record<string, Record<string, number | null>>) => Promise<void>;
  tenderPackages: TenderPackage[];
  submissions: TenderSubmission[];
  onCreate: (tenderPackage: TenderPackage, data: Partial<TenderSubmissionInput>) => Promise<void>;
  onUpdate: (submission: TenderSubmission, data: Partial<TenderSubmissionInput>) => Promise<void>;
  onDelete: (submission: TenderSubmission) => Promise<void>;
}

// Tender submissions received for each tender package and how they were
// assessed — price, conformance, evaluation score and rank, and the
// recommended tenderer — laid out as one comparison table per package. With
// evaluation criteria set, the scores and ranks are worked out from them.
export default function TenderSubmissionsPanel({
  tenderPackages,
  submissions,
  onCreate,
  onUpdate,
  onDelete,
  contracts,
  onUpdatePackage,
  onInvite,
  onUpdateMany,
  onAward,
  onAddContract,
  panelScores,
  onPanelScores,
}: Props) {
  const { user } = useAuth();
  const approvals = useProjectApprovals(tenderPackages[0]?.projectId);
  const [dialog, setDialog] = useState<{ kind: "criteria" | "panel" | "scores" | "panelScores" | "invite" | "recommend" | "contract"; pkg: TenderPackage } | null>(null);
  const confirm = useConfirm();
  const [editing, setEditing] = useState<
    { pkg: TenderPackage; submission: TenderSubmission | null } | null
  >(null);

  const byPackage = new Map<string, TenderSubmission[]>();
  for (const s of submissions) {
    byPackage.set(s.tenderPackageId, [...(byPackage.get(s.tenderPackageId) ?? []), s]);
  }
  // Packages that have submissions, or are at the stage of receiving them.
  const packages = tenderPackages.filter(
    (p) => byPackage.has(p.id) || p.status === "ISSUED" || p.status === "EVALUATION"
  );

  async function handleDelete(submission: TenderSubmission) {
    if (!(await confirm(`Delete the submission from ${submission.tendererName}?`))) return;
    await onDelete(submission);
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Tender Submissions &amp; Assessment
        </h2>
        {tenderPackages.length > 0 && (
          <select data-edit
            value=""
            onChange={(e) => {
              const pkg = tenderPackages.find((p) => p.id === e.target.value);
              if (pkg) setEditing({ pkg, submission: null });
            }}
            aria-label="Add a submission to a tender package"
            className="rounded bg-blue-600 text-white text-sm px-3 py-1.5 hover:bg-blue-700"
          >
            <option value="">+ Add Submission…</option>
            {tenderPackages.map((p) => (
              <option key={p.id} value={p.id}>
                {p.packageNumber ? `${p.packageNumber} · ` : ""}
                {p.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {tenderPackages.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Add a tender package above first, then record the submissions it receives here.
        </p>
      ) : packages.length === 0 ? (
        <EmptyState icon="layers" text="No submissions recorded yet. Packages show here once they're issued or have submissions." />
      ) : (
        <div className="space-y-5">
          {packages.map((pkg) => {
            const mine = byPackage.get(pkg.id) ?? [];
            const rows = evaluate(pkg, mine);
            const received = mine.filter((s) => s.stage === "SUBMITTED");
            const awarded = pkg.status === "AWARDED";
            const untold = notYetTold(pkg, mine);
            const live = pkg.status !== "AWARDED" && pkg.status !== "CANCELLED";
            const scorers = panelOf(pkg.panel).filter((m) => m.scoring);
            const recommended = received.filter((s) => s.recommended);
            const [best] = recommended;
            const approval = awardApproval(approvals, pkg.id);
            const contract = awarded ? contractFor(pkg, contracts) : undefined;
            return (
              <div key={pkg.id}>
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                    {pkg.packageNumber ? `${pkg.packageNumber} · ` : ""}
                    {pkg.title}
                  </span>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full ${TENDER_STATUS_COLORS[pkg.status]}`}
                  >
                    {TENDER_STATUS_LABELS[pkg.status]}
                  </span>
                  {pkg.estimatedValue && (
                    <span className="text-xs text-slate-500 dark:text-slate-400">
                      Estimate {formatCurrency(pkg.estimatedValue)}
                    </span>
                  )}
                  <button data-edit
                    onClick={() => setEditing({ pkg, submission: null })}
                    className="text-xs text-blue-600 dark:text-blue-400 hover:underline ml-auto"
                  >
                    + Add submission
                  </button>
                </div>
                <div className="flex items-center gap-2 flex-wrap mb-2">
                  {live && (
                    <>
                      <button data-edit type="button" className={ACTION} onClick={() => setDialog({ kind: "invite", pkg })}>
                        Invite tenderers
                      </button>
                      <button data-edit type="button" className={ACTION} onClick={() => setDialog({ kind: "criteria", pkg })}>
                        {pkg.criteria.length ? `Criteria (${pkg.criteria.length})` : "Set criteria"}
                      </button>
                      <button data-edit type="button" className={ACTION} onClick={() => setDialog({ kind: "panel", pkg })}>
                        {pkg.panel.length ? `Panel (${pkg.panel.length})` : "Set panel"}
                      </button>
                      {pkg.criteria.length > 0 && received.length > 0 && scorers.length > 0 && (
                        <button data-edit type="button" className={ACTION} onClick={() => setDialog({ kind: "panelScores", pkg })}>
                          {scorers.some((m) => m.userId === user?.id) ? "My scores" : "Panel scores"}
                        </button>
                      )}
                      {pkg.criteria.length > 0 && received.length > 0 && (
                        <button data-edit type="button" className={ACTION} onClick={() => setDialog({ kind: "scores", pkg })}>
                          {scorers.length ? "Agree scores" : "Score"}
                        </button>
                      )}
                      {received.length > 0 && (
                        <button data-edit type="button" className={ACTION} onClick={() => setDialog({ kind: "recommend", pkg })}>
                          Recommend
                        </button>
                      )}
                      {pkg.status === "EVALUATION" && (
                        <button data-edit type="button" className={`${ACTION} !border-blue-600 !text-blue-700 dark:!text-blue-300`} onClick={() => onAward(pkg)}>
                          Award…
                        </button>
                      )}
                    </>
                  )}
                  {untold.length > 0 && (
                    <button
                      data-edit
                      type="button"
                      className={ACTION}
                      title={untold.map((s) => s.tendererName).join(", ")}
                      onClick={() => onUpdateMany(untold.map((submission) => ({ submission, data: { outcomeAdvisedDate: new Date(todayIso()).toISOString() } })))}
                    >
                      Mark {untold.length} unsuccessful as told today
                    </button>
                  )}
                  {awarded && !contract && pkg.awardedTo && (
                    <button data-edit type="button" className={ACTION} onClick={() => setDialog({ kind: "contract", pkg })}>
                      Add contract record
                    </button>
                  )}
                  {contract && (
                    <Link to={`/projects/${pkg.projectId}?tab=budget&section=contracts`} className="text-xs text-blue-700 dark:text-blue-300 hover:underline">
                      Contract record
                    </Link>
                  )}
                  {mine.length > 0 && (
                    <>
                      <Link to={`/projects/${pkg.projectId}/tenders/${pkg.id}/report`} className={ACTION}>
                        Evaluation report
                      </Link>
                      <ExportCsvButton
                        filename={`tender-evaluation-${(pkg.packageNumber || pkg.title).replace(/[^a-z0-9]+/gi, "-").toLowerCase()}`}
                        columns={[
                          { header: "Rank", key: "rank" },
                          { header: "Tenderer", key: "tenderer" },
                          { header: "Stage", key: "stage" },
                          { header: "Received", key: "received" },
                          { header: "Price (excl. GST)", key: "price" },
                          { header: "Against estimate %", key: "vsEstimate" },
                          { header: "Conforming", key: "conforming" },
                          ...pkg.criteria.map((c) => ({ header: `${c.name} (${c.weight}%)`, key: `c-${c.id}` })),
                          { header: "Score out of 100", key: "total" },
                          { header: "Recommended", key: "recommended" },
                          { header: "Outcome told", key: "told" },
                        ]}
                        rows={rows.map(({ submission: s, ...e }) => ({
                          rank: e.rank,
                          tenderer: s.tendererName,
                          stage: STAGES.find(([k]) => k === s.stage)![1],
                          received: s.dateReceived?.slice(0, 10) ?? null,
                          price: s.tenderPrice === null ? null : Number(s.tenderPrice),
                          vsEstimate: e.vsEstimate,
                          conforming: s.conforming === null ? "" : s.conforming ? "Yes" : "No",
                          ...Object.fromEntries(pkg.criteria.map((c) => [`c-${c.id}`, e.scores[c.id]])),
                          total: e.total,
                          recommended: s.recommended ? "Yes" : "",
                          told: s.outcomeAdvisedDate?.slice(0, 10) ?? null,
                        }))}
                      />
                    </>
                  )}
                </div>
                {live && recommended.length === 1 && (
                  <div className="flex items-center gap-2 flex-wrap mb-2 text-xs text-slate-600 dark:text-slate-300">
                    Award to {best.tendererName}:
                    <ApprovalControl
                      projectId={pkg.projectId}
                      entityType="tenderAward"
                      entityId={pkg.id}
                      changed={awardState(approval, best.id, best.tenderPrice === null ? null : Number(best.tenderPrice)) === "changed"}
                    />
                  </div>
                )}
                {rows.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    No submissions recorded for this package.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="text-left text-xs text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-700">
                          <th className="py-1.5 pr-3 font-medium">Rank</th>
                          <th className="py-1.5 pr-3 font-medium">Tenderer</th>
                          <th className="py-1.5 pr-3 font-medium">Received</th>
                          <th className="py-1.5 pr-3 font-medium text-right">Price</th>
                          <th className="py-1.5 pr-3 font-medium">Conforming</th>
                          <th className="py-1.5 pr-3 font-medium text-right">Score</th>
                          <th className="py-1.5 font-medium" />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-700">
                        {rows.map(({ submission: s, rank, total, scored, vsEstimate }) => (
                          <tr key={s.id} className="align-top">
                            <td className="py-2 pr-3 text-slate-700 dark:text-slate-300">
                              {rank ?? "—"}
                            </td>
                            <td className="py-2 pr-3">
                              <span className="text-slate-900 dark:text-slate-100">
                                {s.tendererName}
                              </span>
                              {s.recommended && (
                                <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
                                  Recommended
                                </span>
                              )}
                              {s.stage !== "SUBMITTED" && (
                                <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                                  {s.stage === "INVITED" ? "Invited" : "Declined"}
                                </span>
                              )}
                              {s.outcomeAdvisedDate && (
                                <span className="block text-xs text-slate-500 dark:text-slate-400">Told the outcome {formatDate(s.outcomeAdvisedDate)}</span>
                              )}
                              {s.notes && (
                                <FormattedText className="text-xs text-slate-500 dark:text-slate-400 mt-0.5" text={s.notes} />
                              )}
                            </td>
                            <td className="py-2 pr-3 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {s.dateReceived ? formatDate(s.dateReceived) : "—"}
                            </td>
                            <td className="py-2 pr-3 text-right text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {s.tenderPrice ? formatCurrency(s.tenderPrice) : "—"}
                              {vsEstimate !== null && (
                                <span className="block text-xs text-slate-500 dark:text-slate-400" title="Against the estimate">
                                  {difference(vsEstimate, "On estimate")}
                                </span>
                              )}
                            </td>
                            <td className="py-2 pr-3 text-slate-700 dark:text-slate-300">
                              {s.conforming === null ? "—" : s.conforming ? "Yes" : "No"}
                            </td>
                            <td className="py-2 pr-3 text-right text-slate-700 dark:text-slate-300">
                              {total ??
                                (pkg.criteria.length && s.stage === "SUBMITTED" ? (
                                  <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                                    {scored} of {pkg.criteria.length} scored
                                  </span>
                                ) : (
                                  "—"
                                ))}
                            </td>
                            <td className="py-2 text-right whitespace-nowrap">
                              <button
                                onClick={() => setEditing({ pkg, submission: s })}
                                className="icon-btn"
                                title="Edit"
                                aria-label="Edit"
                              >
                                <Icon name="edit" className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => handleDelete(s)}
                                className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                                title="Delete"
                                aria-label="Delete"
                              >
                                <Icon name="trash" className="w-4 h-4" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {dialog?.kind === "criteria" && (
        <CriteriaDialog
          pkg={dialog.pkg}
          others={tenderPackages.filter((p) => p.id !== dialog.pkg.id)}
          scored={(byPackage.get(dialog.pkg.id) ?? []).some((s) => Object.keys(s.scores).length > 0)}
          onClose={() => setDialog(null)}
          onSave={(data) => onUpdatePackage(dialog.pkg, data)}
        />
      )}
      {dialog?.kind === "panel" && <PanelDialog pkg={dialog.pkg} onClose={() => setDialog(null)} onSave={(data) => onUpdatePackage(dialog.pkg, data)} />}
      {dialog?.kind === "scores" && (
        <ScoresDialog
          pkg={dialog.pkg}
          submissions={byPackage.get(dialog.pkg.id) ?? []}
          panelScores={panelScores.find((p) => p.tenderPackageId === dialog.pkg.id)}
          onClose={() => setDialog(null)} onSave={onUpdateMany} />
      )}
      {dialog?.kind === "panelScores" && user && (
        <PanelScoresDialog
          pkg={dialog.pkg}
          submissions={byPackage.get(dialog.pkg.id) ?? []}
          panelScores={panelScores.find((p) => p.tenderPackageId === dialog.pkg.id)}
          user={user}
          onClose={() => setDialog(null)}
          onSave={(memberId, scores) => onPanelScores(dialog.pkg, memberId, scores)}
        />
      )}
      {dialog?.kind === "invite" && (
        <InviteDialog
          pkg={dialog.pkg}
          existing={(byPackage.get(dialog.pkg.id) ?? []).map((s) => s.tendererName)}
          onClose={() => setDialog(null)}
          onSave={(names) => onInvite(dialog.pkg, names)}
        />
      )}
      {dialog?.kind === "recommend" && (
        <RecommendDialog
          pkg={dialog.pkg}
          submissions={byPackage.get(dialog.pkg.id) ?? []}
          onClose={() => setDialog(null)}
          onSave={async (id, reason) => {
            const changes = (byPackage.get(dialog.pkg.id) ?? [])
              .filter((s) => s.recommended !== (s.id === id))
              .map((submission) => ({ submission, data: { recommended: submission.id === id } }));
            if (changes.length) await onUpdateMany(changes);
            if (reason !== dialog.pkg.recommendationReason) await onUpdatePackage(dialog.pkg, { recommendationReason: reason });
          }}
        />
      )}
      {dialog?.kind === "contract" && <ContractDialog pkg={dialog.pkg} onClose={() => setDialog(null)} onSave={(data) => onAddContract(dialog.pkg, data)} />}

      {editing && (
        <SubmissionFormModal
          pkg={editing.pkg}
          submission={editing.submission}
          onClose={() => setEditing(null)}
          onSave={async (data) => {
            if (editing.submission) await onUpdate(editing.submission, data);
            else await onCreate(editing.pkg, data);
            setEditing(null);
          }}
        />
      )}
    </div>
  );
}

function SubmissionFormModal({
  pkg,
  submission,
  onClose,
  onSave,
}: {
  pkg: TenderPackage;
  submission: TenderSubmission | null;
  onClose: () => void;
  onSave: (data: Partial<TenderSubmissionInput>) => Promise<void>;
}) {
  const [stage, setStage] = useState<TenderStage>(submission?.stage ?? "SUBMITTED");
  const received = stage === "SUBMITTED";
  const byCriteria = pkg.criteria.length > 0;
  const [tendererName, setTendererName] = useState(submission?.tendererName ?? "");
  const [dateReceived, setDateReceived] = useState(submission?.dateReceived?.substring(0, 10) ?? "");
  const [tenderPrice, setTenderPrice] = useState(submission?.tenderPrice ?? "");
  const [conforming, setConforming] = useState(
    submission?.conforming === null || submission?.conforming === undefined
      ? ""
      : submission.conforming
        ? "yes"
        : "no"
  );
  const [score, setScore] = useState(submission?.score ?? "");
  const [rank, setRank] = useState(submission?.rank?.toString() ?? "");
  const [recommended, setRecommended] = useState(submission?.recommended ?? false);
  const [notes, setNotes] = useState(submission?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({
        stage,
        tendererName: tendererName.trim(),
        dateReceived: dateReceived ? new Date(dateReceived).toISOString() : null,
        tenderPrice: tenderPrice ? String(tenderPrice) : null,
        conforming: conforming === "" ? null : conforming === "yes",
        // Worked out from the criteria instead, so what was typed is left as is.
        ...(byCriteria ? {} : { score: score ? String(score) : null, rank: rank || null }),
        recommended,
        notes: notes.trim() || null,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save submission");
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex items-center justify-center p-4 z-50 animate-fade-in">
      <div role="dialog" aria-modal="true" className="bg-white dark:bg-slate-800 rounded-lg shadow-xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {submission ? "Edit Tender Submission" : "New Tender Submission"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">{pkg.title}</p>
          </div>

          {error && (
            <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">
              {error}
            </div>
          )}

          <div>
            <label className={LABEL_CLASS}>Tenderer</label>
            <input
              required
              value={tendererName}
              onChange={(e) => setTendererName(e.target.value)}
              className={INPUT_CLASS}
            />
          </div>

          <div role="group" aria-label="Where they're up to" className="flex flex-wrap gap-4 text-sm text-slate-700 dark:text-slate-300">
            {STAGES.map(([value, label]) => (
              <label key={value} className="flex items-center gap-2">
                <input type="radio" name="tender-stage" checked={stage === value} onChange={() => setStage(value)} />
                {label}
              </label>
            ))}
          </div>

          {received && (
          <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="min-w-0">
              <label className={LABEL_CLASS}>Date Received</label>
              <DateInput
                value={dateReceived}
                onChange={(e) => setDateReceived(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="min-w-0">
              <label className={LABEL_CLASS}>Tender Price ($, Excl. GST)</label>
              <input
                type="number"
                min={0}
                step="0.01"
                value={tenderPrice}
                onChange={(e) => setTenderPrice(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="min-w-0">
              <label className={LABEL_CLASS}>Conforming</label>
              <select
                value={conforming}
                onChange={(e) => setConforming(e.target.value)}
                className={INPUT_CLASS}
              >
                <option value="">Not checked</option>
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </select>
            </div>
            {byCriteria ? (
              <p className="sm:col-span-2 self-end pb-2 text-xs text-slate-500 dark:text-slate-400">
                Its score and rank come from the evaluation criteria: use Score on the package.
              </p>
            ) : (
            <>
            <div className="min-w-0">
              <label className={LABEL_CLASS}>Score (/100)</label>
              <input
                type="number"
                min={0}
                max={100}
                step="0.01"
                value={score}
                onChange={(e) => setScore(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            <div className="min-w-0">
              <label className={LABEL_CLASS}>Rank</label>
              <input
                type="number"
                min={1}
                step={1}
                value={rank}
                onChange={(e) => setRank(e.target.value)}
                className={INPUT_CLASS}
              />
            </div>
            </>
            )}
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
            <input
              type="checkbox"
              checked={recommended}
              onChange={(e) => setRecommended(e.target.checked)}
              className="h-4 w-4"
            />
            Recommended tenderer
          </label>
          </>
          )}

          <div>
            <label className={LABEL_CLASS}>Assessment Notes</label>
            <RichTextArea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Strengths, weaknesses, clarifications, departures"
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save Submission"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
