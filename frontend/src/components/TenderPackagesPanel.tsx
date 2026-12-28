import { useState } from "react";
import FormattedText from "./FormattedText";
import { ShowMoreButton, useShowMore } from "./CollapsibleSection";
import {
  ChecklistItem,
  ChecklistItemInput,
  ContractRecord,
  TenderLogEntry,
  TenderPackage,
  TenderPackageInput,
  TenderPanelScores,
  TenderStatus,
  TenderSubmission,
} from "../types";
import { awardApproval, PROMPT_COLORS, PROMPT_ICONS, submissionCount, tenderPrompts, todayIso, validityExpiry } from "../tender/evaluation";
import TenderLog, { TenderLogActions } from "../tender/TenderLog";
import { missingRequirementItems, packageRequirementStatus } from "../procurementPackageItems";
import { formatCurrency, formatDate } from "../format";
import {
  ALL_TENDER_STATUSES,
  TENDER_METHOD_LABELS,
  TENDER_STATUS_COLORS,
  TENDER_STATUS_LABELS,
  tenderPackageRank,
} from "../tenderMeta";
import { useProjectApprovals } from "../approvals/useApprovals";
import { useMarketToAwardMonths } from "../tender/useTenderDefaults";
import TenderPackageFormModal from "./TenderPackageFormModal";
import { useConfirm } from "../confirm/ConfirmContext";
import AutoExportCsvButton from "./AutoExportCsvButton";
import EmptyState from "./EmptyState";
import { Icon } from "./icons";

interface Props extends TenderLogActions {
  tenderPackages: TenderPackage[];
  submissions: TenderSubmission[];
  log: TenderLogEntry[];
  contracts: ContractRecord[];
  panelScores: TenderPanelScores[];
  // Opens the award step for a package.
  onAward: (tenderPackage: TenderPackage) => void;
  onCreate: (data: Partial<TenderPackageInput>) => Promise<void>;
  onUpdate: (
    tenderPackage: TenderPackage,
    data: Partial<TenderPackageInput>
  ) => Promise<void>;
  onDelete: (tenderPackage: TenderPackage) => Promise<void>;
  // The project's checklist items, to show which of each package's
  // procurement requirements are already on the Procurement Checklist.
  checklistItems?: ChecklistItem[];
  onAddChecklistItems?: (items: Partial<ChecklistItemInput>[]) => Promise<void>;
}

export default function TenderPackagesPanel({
  tenderPackages,
  onCreate,
  onUpdate,
  onDelete,
  checklistItems,
  onAddChecklistItems,
  submissions,
  log,
  contracts,
  onAward,
  panelScores,
  ...logActions
}: Props) {
  const approvals = useProjectApprovals(tenderPackages[0]?.projectId);
  const marketToAwardMonths = useMarketToAwardMonths();
  const [showModal, setShowModal] = useState(false);
  const [addingFor, setAddingFor] = useState<string | null>(null);
  const [addResult, setAddResult] = useState<{ id: string; text: string; error?: boolean } | null>(null);
  const [editing, setEditing] = useState<TenderPackage | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const activeCount = tenderPackages.filter(
    (t) => t.status !== "AWARDED" && t.status !== "CANCELLED"
  ).length;

  function openCreate() {
    setEditing(null);
    setShowModal(true);
  }

  function openEdit(tenderPackage: TenderPackage) {
    setEditing(tenderPackage);
    setShowModal(true);
  }

  async function handleSave(data: Partial<TenderPackageInput>) {
    if (editing) {
      await onUpdate(editing, data);
    } else {
      await onCreate(data);
    }
    setShowModal(false);
    setEditing(null);
  }

  const confirm = useConfirm();

  async function addRequiredItems(tenderPackage: TenderPackage) {
    if (!onAddChecklistItems || !checklistItems) return;
    // Recomputed here so anything already on the checklist is skipped.
    const items = missingRequirementItems(tenderPackage, checklistItems);
    if (items.length === 0) {
      setAddResult({ id: tenderPackage.id, text: "Everything required is already on the Procurement Checklist." });
      return;
    }
    setAddingFor(tenderPackage.id);
    setAddResult(null);
    try {
      await onAddChecklistItems(items);
      setAddResult({
        id: tenderPackage.id,
        text: `Added ${items.length} item${items.length === 1 ? "" : "s"} to the Procurement Checklist.`,
      });
    } catch (err) {
      setAddResult({
        id: tenderPackage.id,
        text: err instanceof Error ? err.message : "Couldn't add the items.",
        error: true,
      });
    } finally {
      setAddingFor(null);
    }
  }

  async function handleDelete(tenderPackage: TenderPackage) {
    if (!await confirm(`Delete "${tenderPackage.title}"? It stays in the recycle bin for 30 days.`)) return;
    await onDelete(tenderPackage);
  }

  async function handleStatusChange(tenderPackage: TenderPackage, status: TenderStatus) {
    if (status === "AWARDED") return onAward(tenderPackage);
    await onUpdate(tenderPackage, { status });
  }

  const sorted = [...tenderPackages].sort((a, b) => {
    const rankDiff = tenderPackageRank(a) - tenderPackageRank(b);
    if (rankDiff !== 0) return rankDiff;
    return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  });

  const shown = useShowMore(sorted);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tenders
          </h2>
          {tenderPackages.length > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {activeCount} active of {tenderPackages.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <AutoExportCsvButton filename="tender-packages" rows={tenderPackages} />
          <button data-edit
            onClick={openCreate}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            + New Package
          </button>
        </div>
      </div>

      {tenderPackages.length === 0 ? (
        <EmptyState icon="layers" text="No tender packages raised yet." addLabel="New Package" onAdd={openCreate} />
      ) : (
        <>
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {shown.visible.map((tenderPackage) => {
              const isExpanded = expandedId === tenderPackage.id;
              const tenderers = submissions.filter((s) => s.tenderPackageId === tenderPackage.id);
              const entries = log.filter((l) => l.tenderPackageId === tenderPackage.id);
              const prompts = tenderPrompts(tenderPackage, tenderers, entries, contracts, todayIso(), {
                approval: awardApproval(approvals, tenderPackage.id),
                panelToScore: panelScores.find((p) => p.tenderPackageId === tenderPackage.id)?.toScore.length,
                marketToAwardMonths,
              });
              const received = submissionCount(tenderPackage, tenderers);
              const expiry = validityExpiry(tenderPackage);
              const dates: [string, string | null][] = [
                ["Issued", tenderPackage.dateIssued],
                ["Site briefing", tenderPackage.siteBriefingDate],
                ["Closes", tenderPackage.closingDate],
                ["Prices valid until", expiry],
                ["Target award", tenderPackage.targetAwardDate],
                ["Awarded", tenderPackage.dateAwarded],
              ];
              return (
                <li key={tenderPackage.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : tenderPackage.id)}
                      aria-expanded={isExpanded}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        {tenderPackage.packageNumber && (
                          <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                            {tenderPackage.packageNumber}
                          </span>
                        )}
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {tenderPackage.title}
                        </span>
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full ${TENDER_STATUS_COLORS[tenderPackage.status]}`}
                        >
                          {TENDER_STATUS_LABELS[tenderPackage.status]}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 mt-1 text-xs text-slate-500 dark:text-slate-400 flex-wrap">
                        <span>{TENDER_METHOD_LABELS[tenderPackage.method]}</span>
                        {tenderPackage.closingDate && (
                          <span>
                            {tenderPackage.closingDate.slice(0, 10) < todayIso() ? "Closed" : "Closes"} {formatDate(tenderPackage.closingDate)}
                          </span>
                        )}
                        {tenderPackage.estimatedValue !== null && (
                          <span>Est. {formatCurrency(tenderPackage.estimatedValue)}</span>
                        )}
                        {tenderPackage.status === "AWARDED" && tenderPackage.awardedTo && (
                          <span>
                            Awarded to {tenderPackage.awardedTo}
                            {tenderPackage.awardedValue !== null &&
                              ` (${formatCurrency(tenderPackage.awardedValue)})`}
                          </span>
                        )}
                      </div>
                      {prompts.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5">
                          {(isExpanded ? prompts : prompts.slice(0, 2)).map((p) => (
                            <li key={p.text} className={`flex items-center gap-1.5 text-xs font-medium ${PROMPT_COLORS[p.tone]}`}>
                              <Icon name={PROMPT_ICONS[p.tone]} className="w-3.5 h-3.5 shrink-0" />
                              {p.text}
                            </li>
                          ))}
                          {!isExpanded && prompts.length > 2 && (
                            <li className="text-xs text-slate-500 dark:text-slate-400">and {prompts.length - 2} more</li>
                          )}
                        </ul>
                      )}
                    </button>
                    <div className="flex items-center gap-2 shrink-0 pt-0.5">
                      <select
                        aria-label="Status"
                        value={tenderPackage.status}
                        onChange={(e) =>
                          handleStatusChange(tenderPackage, e.target.value as TenderStatus)
                        }
                        className="text-xs rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-1.5 py-1"
                      >
                        {ALL_TENDER_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {TENDER_STATUS_LABELS[s]}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => openEdit(tenderPackage)}
                        className="icon-btn"
                        title="Edit"
                        aria-label="Edit"
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(tenderPackage)}
                        className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                        title="Delete"
                        aria-label="Delete"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {checklistItems && (() => {
                    const req = packageRequirementStatus(tenderPackage, checklistItems);
                    if (req.value === null) return null;
                    if (!req.band) {
                      return (
                        <div className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                          Under $75k · below the procurement requirements chart
                        </div>
                      );
                    }
                    const allThere = req.missing.length === 0;
                    const result = addResult?.id === tenderPackage.id ? addResult : null;
                    return (
                      <div className="mt-2 space-y-1.5">
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <span
                            className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium text-white"
                            style={{ background: req.band.color }}
                            title={req.required.join(", ")}
                          >
                            {req.band.label} · {req.required.length} requirement{req.required.length === 1 ? "" : "s"}
                          </span>
                          {allThere ? (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              ✓ All on the Procurement Checklist
                            </span>
                          ) : req.present.length > 0 && !req.bandChanged ? (
                            <span className="text-amber-700 dark:text-amber-400">
                              {req.missing.length} not on the checklist
                            </span>
                          ) : null}
                          {!allThere && onAddChecklistItems && (
                            <button data-edit
                              type="button"
                              onClick={() => addRequiredItems(tenderPackage)}
                              disabled={addingFor !== null}
                              className="rounded border border-teal-700/40 px-2 py-0.5 text-teal-800 dark:text-teal-300 hover:bg-teal-50 dark:hover:bg-teal-900/30 disabled:opacity-50"
                            >
                              {addingFor === tenderPackage.id
                                ? "Adding…"
                                : req.present.length > 0
                                  ? `Add ${req.missing.length} missing item${req.missing.length === 1 ? "" : "s"} to the Procurement Checklist`
                                  : "Add required items to the Procurement Checklist"}
                            </button>
                          )}
                        </div>
                        {req.bandChanged && (
                          <div
                            role="alert"
                            className="rounded border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-900/20 px-2.5 py-1.5 text-xs text-amber-900 dark:text-amber-200"
                          >
                            <div className="font-medium">
                              Value moved {req.previousBand ? `from ${req.previousBand.label} ` : ""}to {req.band.label} —{" "}
                              {req.missing.length} requirement{req.missing.length === 1 ? " is" : "s are"} now missing:
                            </div>
                            <div>{req.missing.join(" · ")}</div>
                            {req.noLongerRequired.length > 0 && (
                              <div className="mt-0.5 text-amber-800/80 dark:text-amber-300/80">
                                No longer required at this value: {req.noLongerRequired.join(" · ")}
                              </div>
                            )}
                          </div>
                        )}
                        {result && (
                          <div
                            className={`text-xs ${result.error ? "text-red-600 dark:text-red-400" : "text-slate-600 dark:text-slate-300"}`}
                          >
                            {result.text}
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {isExpanded && (
                    <div className="mt-3 space-y-3 text-sm border-t border-slate-100 dark:border-slate-700 pt-3">
                      {dates.some(([, d]) => d) && (
                        <dl className="flex flex-wrap gap-x-6 gap-y-2">
                          {dates
                            .filter(([, d]) => d)
                            .map(([label, d]) => (
                              <div key={label}>
                                <dt className="text-xs text-slate-500 dark:text-slate-400">{label}</dt>
                                <dd className="text-slate-800 dark:text-slate-200">{formatDate(d)}</dd>
                              </div>
                            ))}
                        </dl>
                      )}
                      {tenderPackage.description && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Description
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={tenderPackage.description} />
                        </div>
                      )}
                      {tenderPackage.notes && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Notes
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={tenderPackage.notes} />
                        </div>
                      )}
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Managed by {tenderPackage.managedByName}
                        {received > 0 && ` · ${received} submission${received === 1 ? "" : "s"} received`}
                      </div>
                      <TenderLog pkg={tenderPackage} entries={entries} {...logActions} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <ShowMoreButton state={shown} noun="packages" />
        </>
      )}

      {showModal && (
        <TenderPackageFormModal
          tenderPackage={editing}
          listed={submissions.filter((s) => s.tenderPackageId === editing?.id && s.stage === "SUBMITTED").length}
          onClose={() => {
            setShowModal(false);
            setEditing(null);
          }}
          onSave={handleSave}
        />
      )}
    </div>
  );
}
