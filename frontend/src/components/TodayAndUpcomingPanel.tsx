import { useMemo, useState } from "react";
import { Link } from "react-router";
import { ActionItem, Project, Task, Slim } from "../types";
import { updateUpcomingManagerFilter } from "../api";
import { useAuth } from "../auth/AuthContext";
import { ACTION_TYPE_COLORS, ACTION_TYPE_LABELS } from "../actionItemMeta";
import DateInput from "./DateInput";

type Bucket = "OVERDUE" | "TODAY" | "WEEK" | "LATER" | "NONE";

const BUCKET_ORDER: Bucket[] = ["OVERDUE", "TODAY", "WEEK", "LATER", "NONE"];

const BUCKET_LABELS: Record<Bucket, string> = {
  OVERDUE: "Overdue",
  TODAY: "Due Today",
  WEEK: "Due This Week",
  LATER: "Later",
  NONE: "No Due Date",
};

interface UnifiedItem {
  key: string;
  kind: "TASK" | "ACTION" | "DECISION";
  title: string;
  dueDate: string | null;
  project?: { id: string; name: string };
  ownerName?: string | null;
  onComplete: () => void;
  task?: Task;
  action?: Slim<ActionItem>;
}

interface Props {
  // Used to work out each item's project manager for the filter.
  projects: Project[];
  tasks: Task[];
  actionItems: Slim<ActionItem>[];
  onCompleteTask: (task: Task) => void;
  onCompleteAction: (actionItem: Slim<ActionItem>) => void;
  onUpdateTaskDueDate: (task: Task, dueDate: string | null) => void;
  onUpdateActionDueDate: (actionItem: Slim<ActionItem>, dueDate: string | null) => void;
  // Select mode: complete or re-date several items at once.
  onBulkUpdate?: (
    tasks: Task[],
    actions: Slim<ActionItem>[],
    change: { complete?: boolean; dueDate?: string | null }
  ) => Promise<void>;
}

function toDateInputValue(value: string | null): string {
  return value ? value.substring(0, 10) : "";
}

function dayStart(value: string | Date): Date {
  const d = new Date(value);
  d.setHours(0, 0, 0, 0);
  return d;
}

function bucketFor(dueDate: string | null, todayStart: Date, weekEnd: Date): Bucket {
  if (!dueDate) return "NONE";
  const d = dayStart(dueDate);
  if (d < todayStart) return "OVERDUE";
  if (d.getTime() === todayStart.getTime()) return "TODAY";
  if (d < weekEnd) return "WEEK";
  return "LATER";
}

const KIND_BADGE_COLORS: Record<UnifiedItem["kind"], string> = {
  TASK: "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-300",
  ACTION: ACTION_TYPE_COLORS.ACTION,
  DECISION: ACTION_TYPE_COLORS.DECISION,
};

const KIND_BADGE_LABELS: Record<UnifiedItem["kind"], string> = {
  TASK: "Task",
  ACTION: ACTION_TYPE_LABELS.ACTION,
  DECISION: ACTION_TYPE_LABELS.DECISION,
};

// Merges portfolio-wide Tasks and Actions/Decisions into one prioritized,
// date-bucketed list — the single place to see and clear everything that's
// due, rather than checking a tasks panel and an actions panel separately.
export default function TodayAndUpcomingPanel({
  projects,
  tasks,
  actionItems,
  onCompleteTask,
  onCompleteAction,
  onUpdateTaskDueDate,
  onUpdateActionDueDate,
  onBulkUpdate,
}: Props) {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkDate, setBulkDate] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const { user, refreshUser } = useAuth();
  // The Project Manager filter is saved on the user's account (not in the
  // browser), so it's the same on every login and device.
  const [managerFilter, setManagerFilter] = useState(user?.upcomingManagerFilter ?? "");
  const [filterError, setFilterError] = useState<string | null>(null);

  const managerByProjectId = useMemo(
    () => new Map(projects.map((p) => [p.id, p.projectManager ?? ""])),
    [projects]
  );
  const managers = useMemo(() => {
    const names = new Set(projects.map((p) => p.projectManager).filter((n): n is string => !!n));
    // Keep a saved name selectable even if no project uses it any more.
    if (managerFilter) names.add(managerFilter);
    return Array.from(names).sort((a, b) => a.localeCompare(b));
  }, [projects, managerFilter]);

  async function changeManagerFilter(value: string) {
    const previous = managerFilter;
    setManagerFilter(value);
    setFilterError(null);
    try {
      await updateUpcomingManagerFilter(value || null);
      await refreshUser();
    } catch (err) {
      setManagerFilter(previous);
      setFilterError(err instanceof Error ? err.message : "Couldn't save the filter");
    }
  }

  // Portfolio-wide items belong to no project, so they show under any filter.
  function matchesManager(project: { id: string } | undefined) {
    if (!managerFilter || !project) return true;
    return managerByProjectId.get(project.id) === managerFilter;
  }

  const todayStart = dayStart(new Date());
  const weekEnd = new Date(todayStart);
  weekEnd.setDate(weekEnd.getDate() + 7);

  const openActionItems = actionItems.filter(
    (a) => a.status !== "DONE" && matchesManager(a.project)
  );
  const filteredTasks = tasks.filter((t) => matchesManager(t.project));

  const items: UnifiedItem[] = [
    ...filteredTasks.map((task) => ({
      key: `task-${task.id}`,
      kind: "TASK" as const,
      title: task.title,
      dueDate: task.dueDate,
      project: task.project,
      onComplete: () => onCompleteTask(task),
      task,
    })),
    ...openActionItems.map((actionItem) => ({
      key: `action-${actionItem.id}`,
      kind: (actionItem.type === "DECISION" ? "DECISION" : "ACTION") as UnifiedItem["kind"],
      title: actionItem.title,
      dueDate: actionItem.dueDate,
      project: actionItem.project,
      ownerName: actionItem.ownerName,
      onComplete: () => onCompleteAction(actionItem),
      action: actionItem,
    })),
  ];

  const buckets: Record<Bucket, UnifiedItem[]> = {
    OVERDUE: [],
    TODAY: [],
    WEEK: [],
    LATER: [],
    NONE: [],
  };
  for (const item of items) {
    buckets[bucketFor(item.dueDate, todayStart, weekEnd)].push(item);
  }
  for (const bucket of BUCKET_ORDER) {
    buckets[bucket].sort((a, b) => {
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return a.title.localeCompare(b.title);
    });
  }

  const total = items.length;

  function toggleSelected(key: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  async function applyBulk(change: { complete?: boolean; dueDate?: string | null }) {
    if (!onBulkUpdate) return;
    const chosen = items.filter((i) => selected.has(i.key));
    setBulkBusy(true);
    try {
      await onBulkUpdate(
        chosen.flatMap((i) => (i.task ? [i.task] : [])),
        chosen.flatMap((i) => (i.action ? [i.action] : [])),
        change
      );
      setSelected(new Set());
      setBulkDate("");
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex items-center justify-between gap-3 mb-3 flex-wrap">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Today &amp; Upcoming
        </h2>
        <div className="flex items-center gap-3 flex-wrap">
          {total > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {buckets.OVERDUE.length} overdue · {total} open
            </span>
          )}
          {onBulkUpdate && total > 0 && (
            <button
              type="button"
              onClick={() => {
                setSelecting((v) => !v);
                setSelected(new Set());
              }}
              className="text-xs px-2.5 py-1 rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
            >
              {selecting ? "Done selecting" : "Select…"}
            </button>
          )}
          <select
            value={managerFilter}
            onChange={(e) => changeManagerFilter(e.target.value)}
            aria-label="Filter by project manager"
            title="Saved to your account"
            className="rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1 text-xs"
          >
            <option value="">All project managers</option>
            {managers.map((name) => (
              <option key={name} value={name}>
                {name === user?.name ? `${name} (me)` : name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {filterError && (
        <p className="text-xs text-red-600 dark:text-red-400 mb-2">{filterError}</p>
      )}

      {selecting && (
        <div className="sticky top-[var(--app-header-h,0px)] z-10 mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-blue-50 dark:bg-blue-900/30 border border-blue-200 dark:border-blue-800 px-3 py-2 text-sm">
          <span className="text-blue-900 dark:text-blue-100 font-medium">{selected.size} selected</span>
          <button
            type="button"
            onClick={() => setSelected(new Set(items.map((i) => i.key)))}
            className="text-xs text-blue-700 dark:text-blue-300 hover:underline"
          >
            Select all
          </button>
          <span className="flex-1" />
          <button
            type="button"
            disabled={selected.size === 0 || bulkBusy}
            onClick={() => applyBulk({ complete: true })}
            className="text-xs px-3 py-1.5 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            Mark complete
          </button>
          <DateInput
            value={bulkDate}
            onChange={(e) => setBulkDate(e.target.value)}
            aria-label="New due date for the selected items"
            className="text-xs rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-1.5 py-1"
          />
          <button
            type="button"
            disabled={selected.size === 0 || !bulkDate || bulkBusy}
            onClick={() => applyBulk({ dueDate: new Date(bulkDate).toISOString() })}
            className="text-xs px-3 py-1.5 rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-50"
          >
            Move due date
          </button>
        </div>
      )}

      {total === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {managerFilter
            ? `Nothing outstanding on ${managerFilter}'s projects.`
            : "Nothing outstanding — no open tasks or actions across the portfolio."}
        </p>
      ) : (
        <div className="space-y-5">
          {BUCKET_ORDER.filter((bucket) => buckets[bucket].length > 0).map((bucket) => (
            <div key={bucket}>
              <h3
                className={`text-xs font-semibold uppercase tracking-wide mb-2 ${
                  bucket === "OVERDUE"
                    ? "text-red-600 dark:text-red-400"
                    : "text-slate-600 dark:text-slate-300"
                }`}
              >
                {BUCKET_LABELS[bucket]} ({buckets[bucket].length})
              </h3>
              <ul className="divide-y divide-slate-100 dark:divide-slate-700">
                {buckets[bucket].map((item) => (
                  <li key={item.key} className="py-2.5 flex items-start gap-3">
                    {selecting ? (
                      <input
                        type="checkbox"
                        checked={selected.has(item.key)}
                        onChange={() => toggleSelected(item.key)}
                        title="Select"
                        aria-label={`Select "${item.title}"`}
                        className="h-4 w-4 mt-0.5 shrink-0 accent-blue-600"
                      />
                    ) : (
                      <input
                        type="checkbox"
                        checked={false}
                        onChange={item.onComplete}
                        title="Mark complete"
                        className="h-4 w-4 mt-0.5 shrink-0"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${KIND_BADGE_COLORS[item.kind]}`}
                        >
                          {KIND_BADGE_LABELS[item.kind]}
                        </span>
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                          {item.title}
                        </span>
                      </div>
                      {item.project && (
                        <Link
                          to={
                            item.kind === "TASK"
                              ? `/projects/${item.project.id}?tab=schedule&section=tasks`
                              : `/projects/${item.project.id}?tab=overview&section=actions`
                          }
                          className="text-xs text-blue-600 dark:text-blue-400 hover:underline mt-0.5 inline-block"
                        >
                          {item.project.name}
                        </Link>
                      )}
                    </div>
                    <div className="text-right shrink-0">
                      <DateInput
                        value={toDateInputValue(item.dueDate)}
                        onChange={(e) => {
                          const dueDate = e.target.value ? new Date(e.target.value).toISOString() : null;
                          if (item.task) onUpdateTaskDueDate(item.task, dueDate);
                          else if (item.action) onUpdateActionDueDate(item.action, dueDate);
                        }}
                        title="Edit due date"
                        className={`text-xs rounded border px-1.5 py-1 dark:bg-slate-700 ${
                          bucket === "OVERDUE"
                            ? "border-red-300 dark:border-red-800 text-red-600 dark:text-red-400 font-medium"
                            : "border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300"
                        }`}
                      />
                      {item.ownerName && (
                        <div className="text-xs text-slate-500 dark:text-slate-400">
                          {item.ownerName}
                        </div>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
