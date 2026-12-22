import { FormEvent, useState } from "react";
import { ActionItem, ActionItemInput, MeetingMinutes, Task, TaskInput } from "../types";
import { formatDate } from "../format";
import { ACTION_STATUS_COLORS, ACTION_STATUS_LABELS } from "../actionItemMeta";

// A task or an action item, as one list for a meeting.
export interface MeetingItem {
  id: string;
  title: string;
  owner: string | null;
  dueDate: string | null;
  done: boolean;
  decision: boolean;
  task?: Task;
  action?: ActionItem;
}

export function meetingItems(tasks: Task[], actionItems: ActionItem[], manager: string | null | undefined): Map<string, MeetingItem[]> {
  const byMeeting = new Map<string, MeetingItem[]>();
  const add = (meetingId: string | null | undefined, item: MeetingItem) => {
    if (meetingId) byMeeting.set(meetingId, [...(byMeeting.get(meetingId) ?? []), item]);
  };
  for (const t of tasks) {
    add(t.meetingMinutesId, { id: t.id, title: t.title, owner: manager ?? null, dueDate: t.dueDate, done: t.status === "DONE", decision: false, task: t });
  }
  for (const a of actionItems) {
    add(a.meetingMinutesId, { id: a.id, title: a.title, owner: a.ownerName, dueDate: a.dueDate, done: a.status === "DONE", decision: a.type === "DECISION", action: a });
  }
  return byMeeting;
}

interface Props {
  meeting: MeetingMinutes;
  items: MeetingItem[];
  // For the latest meeting: what earlier ones left open.
  earlier: MeetingItem[];
  onCreateAction: (data: Partial<ActionItemInput>) => Promise<void>;
  onUpdateTask: (task: Task, changes: Partial<TaskInput>) => Promise<void>;
  onUpdateAction: (action: ActionItem, changes: Partial<ActionItemInput>) => Promise<void>;
  // Reads "Action: …" lines and action lists in the summary and notes.
  onFindInNotes: () => Promise<void>;
}

export default function MeetingActions({ meeting, items, earlier, onCreateAction, onUpdateTask, onUpdateAction, onFindInNotes }: Props) {
  const [quickTitle, setQuickTitle] = useState("");
  const [adding, setAdding] = useState(false);
  const [finding, setFinding] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const actions = items.filter((i) => !i.decision);
  const decisions = items.filter((i) => i.decision);

  async function attempt(work: () => Promise<void>, message: string) {
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : message);
    }
  }

  async function handleQuickAdd(e: FormEvent) {
    e.preventDefault();
    if (!quickTitle.trim()) return;
    setAdding(true);
    await attempt(async () => {
      await onCreateAction({
        title: quickTitle.trim(),
        type: "ACTION",
        status: "OPEN",
        dateRaised: meeting.meetingDate,
        meetingMinutesId: meeting.id,
      });
      setQuickTitle("");
    }, "Couldn't add the action");
    setAdding(false);
  }

  async function toggle(item: MeetingItem) {
    setSaving(item.id);
    await attempt(async () => {
      if (item.task) await onUpdateTask(item.task, { status: item.done ? "TODO" : "DONE" });
      else if (item.action) await onUpdateAction(item.action, { status: item.done ? "OPEN" : "DONE" });
    }, "Couldn't save that");
    setSaving(null);
  }

  const today = new Date().toISOString().slice(0, 10);
  const list = (rows: MeetingItem[]) => (
    <ul className="space-y-1.5 mb-2">
      {rows.map((i) => {
        const late = !i.done && !!i.dueDate && i.dueDate.slice(0, 10) < today;
        return (
          <li key={i.id} className="flex items-start gap-2 text-xs">
            <input
              data-edit
              type="checkbox"
              checked={i.done}
              disabled={saving === i.id}
              onChange={() => toggle(i)}
              aria-label={`Done: ${i.title}`}
              className="mt-0.5 h-3.5 w-3.5 shrink-0"
            />
            <span className="min-w-0 flex-1">
              <span className={i.done ? "line-through text-slate-500 dark:text-slate-400" : "text-slate-700 dark:text-slate-300"}>{i.title}</span>
              {(i.owner || i.dueDate) && (
                <span className="text-slate-500 dark:text-slate-400">
                  {i.owner && ` · ${i.owner}`}
                  {i.dueDate && <span className={late ? "text-red-600 dark:text-red-400" : ""}>{` · due ${formatDate(i.dueDate)}`}</span>}
                </span>
              )}
            </span>
            {i.task ? (
              <span className="px-1.5 py-0.5 rounded-full shrink-0 bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                PM task
              </span>
            ) : (
              i.action?.status === "IN_PROGRESS" && (
                <span className={`px-1.5 py-0.5 rounded-full shrink-0 ${ACTION_STATUS_COLORS.IN_PROGRESS}`}>
                  {ACTION_STATUS_LABELS.IN_PROGRESS}
                </span>
              )
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <div>
      {decisions.length > 0 && (
        <div className="mb-3">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">Decisions</div>
          <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-300">
            {decisions.map((d) => (
              <li key={d.id}>{d.title}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex items-center justify-between mb-1 gap-3">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Actions from this meeting</div>
        {(meeting.summary || meeting.notes) && (
          <button
            data-edit
            onClick={async () => {
              setFinding(true);
              await attempt(onFindInNotes, "Couldn't read the notes");
              setFinding(false);
            }}
            disabled={finding}
            title={'Looks for lines like "Action: Sam to…" and lists under an "Actions" heading'}
            className="text-xs text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
          >
            {finding ? "Looking…" : "Find actions in the notes"}
          </button>
        )}
      </div>

      {error && (
        <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-xs rounded p-2 mb-2">{error}</div>
      )}

      {actions.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 mb-2">No actions recorded from this meeting yet.</p>
      ) : (
        list(actions)
      )}

      <form data-edit onSubmit={handleQuickAdd} className="flex gap-2">
        <input
          value={quickTitle}
          onChange={(e) => setQuickTitle(e.target.value)}
          placeholder="Quick-add an action…"
          className="flex-1 min-w-0 rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1 text-xs"
        />
        <button
          type="submit"
          disabled={adding || !quickTitle.trim()}
          className="text-xs px-2 py-1 rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50 shrink-0"
        >
          + Add
        </button>
      </form>

      {earlier.length > 0 && (
        <div className="mt-3">
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
            Still open from earlier meetings ({earlier.length})
          </div>
          {list(earlier)}
        </div>
      )}
    </div>
  );
}
