import { useState } from "react";
import FormattedText from "./FormattedText";
import { ShowMoreButton, useShowMore } from "./CollapsibleSection";
import { Milestone, MilestoneInput } from "../types";
import { formatDate } from "../format";
import MilestoneFormModal from "./MilestoneFormModal";
import { useConfirm } from "../confirm/ConfirmContext";
import AutoExportCsvButton from "./AutoExportCsvButton";
import ProgrammeImportModal from "./ProgrammeImportModal";
import EmptyState from "./EmptyState";
import { Icon } from "./icons";

interface Props {
  projectId: string;
  milestones: Milestone[];
  onCreate: (data: Partial<MilestoneInput>) => Promise<void>;
  onUpdate: (
    milestone: Milestone,
    data: Partial<MilestoneInput>
  ) => Promise<void>;
  onDelete: (milestone: Milestone) => Promise<void>;
  onReorder: (milestone: Milestone, direction: "up" | "down") => Promise<void>;
  onImported: () => Promise<void>;
}

export default function MilestonesPanel({
  projectId,
  milestones,
  onCreate,
  onUpdate,
  onDelete,
  onReorder,
  onImported,
}: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Milestone | null>(null);
  const [importing, setImporting] = useState(false);
  const [imported, setImported] = useState<string | null>(null);

  const overallPercent =
    milestones.length === 0
      ? null
      : Math.round(
          milestones.reduce((sum, m) => sum + m.percentComplete, 0) /
            milestones.length
        );

  function openCreate() {
    setEditing(null);
    setShowModal(true);
  }

  function openEdit(milestone: Milestone) {
    setEditing(milestone);
    setShowModal(true);
  }

  async function handleSave(data: Partial<MilestoneInput>) {
    if (editing) {
      await onUpdate(editing, data);
    } else {
      await onCreate(data);
    }
    setShowModal(false);
    setEditing(null);
  }

  const confirm = useConfirm();

  async function handleDelete(milestone: Milestone) {
    if (!await confirm(`Delete milestone "${milestone.taskActivity}"? It stays in the recycle bin for 30 days.`))
      return;
    await onDelete(milestone);
  }

  const shown = useShowMore(milestones);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Milestones
          </h2>
          {overallPercent !== null && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {overallPercent}% complete overall
            </span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <AutoExportCsvButton filename="milestones" rows={milestones} />
          <button data-edit
            onClick={() => setImporting(true)}
            className="px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
          >
            Import programme
          </button>
          <button data-edit
            onClick={openCreate}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            + New Milestone
          </button>
        </div>
      </div>

      {imported && (
        <p role="status" className="mb-3 rounded bg-green-50 dark:bg-green-900/30 text-green-800 dark:text-green-300 text-sm p-2">
          {imported}
        </p>
      )}

      {milestones.length === 0 ? (
        <EmptyState icon="flag" text="No milestones yet." addLabel="New Milestone" onAdd={openCreate} />
      ) : (
        <div className="overflow-x-auto">
          <>
            <ul className="divide-y divide-slate-100 dark:divide-slate-700 min-w-[640px]">
              {shown.visible.map((milestone, index) => (
                <li key={milestone.id} className="py-3">
                  <div className="flex items-start gap-3">
                    <div className="flex flex-col shrink-0 pt-0.5">
                      <button data-edit
                        onClick={() => onReorder(milestone, "up")}
                        disabled={index === 0}
                        className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed leading-none text-xs"
                        aria-label="Move up"
                      >
                        ▲
                      </button>
                      <button data-edit
                        onClick={() => onReorder(milestone, "down")}
                        disabled={index === milestones.length - 1}
                        className="text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300 disabled:opacity-30 disabled:cursor-not-allowed leading-none text-xs"
                        aria-label="Move down"
                      >
                        ▼
                      </button>
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        {milestone.wbsItem && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {milestone.wbsItem}
                          </span>
                        )}
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {milestone.taskActivity}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 mt-1.5">
                        <div className="w-32 h-1.5 rounded-full bg-slate-100 dark:bg-slate-700 overflow-hidden">
                          <div
                            className="h-full bg-blue-600 dark:bg-blue-500"
                            style={{ width: `${milestone.percentComplete}%` }}
                          />
                        </div>
                        <span className="text-xs text-slate-500 dark:text-slate-400">
                          {milestone.percentComplete}%
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2 text-xs text-slate-500 dark:text-slate-400">
                        <div>
                          Start:{" "}
                          {milestone.startDate
                            ? formatDate(milestone.startDate)
                            : "After previous"}
                        </div>
                        <div>
                          Original: {formatDate(milestone.originalCompletion)}
                        </div>
                        <div>
                          Forecast: {formatDate(milestone.forecastedCompletion)}
                        </div>
                        <div>
                          Actual: {formatDate(milestone.actualCompletion)}
                        </div>
                      </div>

                      {milestone.notes && (
                        <FormattedText
                          className="text-xs text-slate-500 dark:text-slate-400 mt-1.5"
                          text={milestone.notes}
                        />
                      )}
                    </div>

                    <div className="flex items-center gap-3 shrink-0 pt-0.5">
                      <button
                        onClick={() => openEdit(milestone)}
                        className="icon-btn"
                        title="Edit"
                        aria-label="Edit"
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(milestone)}
                        className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                        title="Delete"
                        aria-label="Delete"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <ShowMoreButton state={shown} noun="milestones" />
          </>
        </div>
      )}

      {importing && (
        <ProgrammeImportModal
          projectId={projectId}
          milestones={milestones}
          onClose={() => setImporting(false)}
          onImported={async (message) => {
            await onImported();
            setImporting(false);
            setImported(message);
          }}
        />
      )}

      {showModal && (
        <MilestoneFormModal
          milestone={editing}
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
