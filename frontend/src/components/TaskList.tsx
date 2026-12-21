import { FormEvent, useState } from "react";
import { ShowMoreButton, useShowMore } from "./CollapsibleSection";
import { Attachment, Task, TaskInput, TaskRecurrence, TaskStatus } from "../types";
import { TaskImageButton, TaskImageStrip } from "./TaskImages";
import { ALL_TASK_RECURRENCES, TASK_RECURRENCE_LABELS, isTaskOverdue } from "../taskMeta";
import { Icon } from "./icons";
import DateInput from "./DateInput";
import StatusBoard from "./StatusBoard";
import { formatDate as formatDisplayDate } from "../format";
import ViewToggle, { BoardView, loadView, saveView } from "./ViewToggle";

const STATUS_ORDER: TaskStatus[] = ["TODO", "IN_PROGRESS", "DONE"];

const STATUS_LABELS: Record<TaskStatus, string> = {
  TODO: "To Do",
  IN_PROGRESS: "In Progress",
  DONE: "Done",
};

function formatDate(value: string | null): string {
  if (!value) return "";
  return value.substring(0, 10);
}

const HIDE_COMPLETED_KEY = "taskList.hideCompleted";

function readHideCompleted(): boolean {
  try {
    return localStorage.getItem(HIDE_COMPLETED_KEY) === "true";
  } catch {
    return false;
  }
}

function writeHideCompleted(value: boolean) {
  try {
    localStorage.setItem(HIDE_COMPLETED_KEY, String(value));
  } catch {
    // Preference just won't persist.
  }
}

interface Props {
  tasks: Task[];
  title?: string;
  description?: string;
  onAdd: (
    title: string,
    dueDate: string | null,
    recurrence: TaskRecurrence
  ) => Promise<void>;
  onUpdate: (task: Task, changes: Partial<TaskInput>) => Promise<void>;
  onDelete: (task: Task) => Promise<void>;
  // Project tasks only: the project's attachments (the ones with this
  // task's id are shown as its images), and adding or removing an image.
  attachments?: Attachment[];
  onAttachImage?: (task: Task, file: File) => Promise<void>;
  onDeleteImage?: (image: Attachment) => Promise<void>;
}

export default function TaskList({
  tasks,
  title = "Tasks",
  description,
  onAdd,
  onUpdate,
  onDelete,
  attachments,
  onAttachImage,
  onDeleteImage,
}: Props) {
  const imagesByTask = new Map<string, Attachment[]>();
  for (const a of attachments ?? []) {
    if (!a.taskId) continue;
    imagesByTask.set(a.taskId, [...(imagesByTask.get(a.taskId) ?? []), a]);
  }
  const [view, setView] = useState<BoardView>(() => loadView("tasks"));
  function changeView(v: BoardView) {
    setView(v);
    saveView("tasks", v);
  }
  const [newTitle, setNewTitle] = useState("");
  const [newDueDate, setNewDueDate] = useState("");
  const [newRecurrence, setNewRecurrence] = useState<TaskRecurrence>("NONE");
  const [adding, setAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDescription, setEditDescription] = useState("");
  const [editRecurrence, setEditRecurrence] = useState<TaskRecurrence>("NONE");
  const [savingEdit, setSavingEdit] = useState(false);
  const [hideCompleted, setHideCompleted] = useState(readHideCompleted);

  function toggleHideCompleted() {
    const next = !hideCompleted;
    setHideCompleted(next);
    writeHideCompleted(next);
  }

  async function handleAdd(e: FormEvent) {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setAdding(true);
    try {
      await onAdd(
        newTitle.trim(),
        newDueDate ? new Date(newDueDate).toISOString() : null,
        newRecurrence
      );
      setNewTitle("");
      setNewDueDate("");
      setNewRecurrence("NONE");
    } finally {
      setAdding(false);
    }
  }

  function startEdit(task: Task) {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditDescription(task.description ?? "");
    setEditRecurrence(task.recurrence);
  }

  function cancelEdit() {
    setEditingId(null);
  }

  async function saveEdit(task: Task) {
    if (!editTitle.trim()) return;
    setSavingEdit(true);
    try {
      await onUpdate(task, {
        title: editTitle.trim(),
        description: editDescription.trim() || null,
        recurrence: editRecurrence,
      });
      setEditingId(null);
    } finally {
      setSavingEdit(false);
    }
  }

  const done = tasks.filter((t) => t.status === "DONE").length;
  const visibleTasks = hideCompleted ? tasks.filter((t) => t.status !== "DONE") : tasks;

  const shown = useShowMore(visibleTasks);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex items-center justify-between mb-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {title}
          </h2>
          {description && (
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {description}
            </p>
          )}
        </div>
        {tasks.length > 0 && (
          <div className="flex items-center gap-3 shrink-0">
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {done}/{tasks.length} complete
            </span>
            {done > 0 && (
              <button
                onClick={toggleHideCompleted}
                className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
              >
                {hideCompleted ? `Show completed (${done})` : "Hide completed"}
              </button>
            )}
          </div>
        )}
      </div>

      {tasks.length > 0 && <ViewToggle view={view} onChange={changeView} />}
      {tasks.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
          No tasks yet.
        </p>
      ) : view === "board" ? (
        <div className="mb-3">
          <StatusBoard
            items={tasks}
            columns={[
              { status: "TODO", label: "To do" },
              { status: "IN_PROGRESS", label: "In progress" },
              { status: "DONE", label: "Done" },
            ]}
            statusOf={(t) => t.status}
            onMove={(t, st) => onUpdate(t, { status: st })}
            renderCard={(t) => (
              <div>
                <div className="font-medium text-slate-900 dark:text-slate-100">{t.title}</div>
                {t.dueDate && <div className="text-xs text-slate-500 dark:text-slate-400 mt-1">Due {formatDisplayDate(t.dueDate)}</div>}
                {(imagesByTask.get(t.id)?.length ?? 0) > 0 && (
                  <div className="text-xs text-slate-500 dark:text-slate-400 mt-1 inline-flex items-center gap-1">
                    <Icon name="camera" className="w-3 h-3" /> {imagesByTask.get(t.id)!.length}
                  </div>
                )}
              </div>
            )}
          />
        </div>
      ) : visibleTasks.length === 0 ? (
        <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">
          All tasks complete.
        </p>
      ) : (
        <>
          <ul className="divide-y divide-slate-100 dark:divide-slate-700 mb-3">
            {shown.visible.map((task) => {
              const isEditing = editingId === task.id;
              return (
                <li key={task.id} className="py-2">
                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Task title"
                        autoFocus
                        className="w-full text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1"
                      />
                      <textarea
                        value={editDescription}
                        onChange={(e) => setEditDescription(e.target.value)}
                        placeholder="Description (optional)"
                        rows={2}
                        className="w-full text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1"
                      />
                      <select
                        value={editRecurrence}
                        onChange={(e) => setEditRecurrence(e.target.value as TaskRecurrence)}
                        className="text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1"
                      >
                        {ALL_TASK_RECURRENCES.map((r) => (
                          <option key={r} value={r}>
                            {TASK_RECURRENCE_LABELS[r]}
                          </option>
                        ))}
                      </select>
                      <div className="flex justify-end gap-3">
                        <button
                          onClick={cancelEdit}
                          className="text-xs text-slate-500 dark:text-slate-400 hover:underline"
                        >
                          Cancel
                        </button>
                        <button
                          onClick={() => saveEdit(task)}
                          disabled={savingEdit || !editTitle.trim()}
                          className="text-xs px-2 py-1 rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                        >
                          {savingEdit ? "Saving…" : "Save"}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                    <div className="flex items-center gap-3">
                      <input
                        data-edit
                        type="checkbox"
                        checked={task.status === "DONE"}
                        onChange={(e) =>
                          onUpdate(task, {
                            status: e.target.checked ? "DONE" : "TODO",
                          })
                        }
                        className="h-4 w-4"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm ${
                              task.status === "DONE"
                                ? "line-through text-slate-500 dark:text-slate-400"
                                : "text-slate-900 dark:text-slate-100"
                            }`}
                          >
                            {task.title}
                          </span>
                          {task.recurrence !== "NONE" && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400 shrink-0">
                              {TASK_RECURRENCE_LABELS[task.recurrence]}
                            </span>
                          )}
                        </div>
                        {task.description && (
                          <div className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            {task.description}
                          </div>
                        )}
                      </div>
                      <select
                        aria-label="Status"
                        value={task.status}
                        onChange={(e) =>
                          onUpdate(task, { status: e.target.value as TaskStatus })
                        }
                        className="text-xs rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1"
                      >
                        {STATUS_ORDER.map((s) => (
                          <option key={s} value={s}>
                            {STATUS_LABELS[s]}
                          </option>
                        ))}
                      </select>
                      <DateInput
                        value={formatDate(task.dueDate)}
                        onChange={(e) =>
                          onUpdate(task, {
                            dueDate: e.target.value
                              ? new Date(e.target.value).toISOString()
                              : null,
                          })
                        }
                        className={`text-xs rounded border px-2 py-1 dark:bg-slate-700 ${
                          isTaskOverdue(task)
                            ? "border-red-300 dark:border-red-800 text-red-600 dark:text-red-400"
                            : "border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300"
                        }`}
                      />
                      {onAttachImage && <TaskImageButton onAttach={(file) => onAttachImage(task, file)} />}
                      <button
                        onClick={() => startEdit(task)}
                        className="icon-btn"
                        title="Edit"
                        aria-label="Edit"
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => onDelete(task)}
                        className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                        title="Delete"
                        aria-label="Delete"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="pl-7">
                      <TaskImageStrip images={imagesByTask.get(task.id) ?? []} onDelete={onDeleteImage} />
                    </div>
                    </>
                  )}
                </li>
              );
            })}
          </ul>
          <ShowMoreButton state={shown} noun="tasks" />
        </>
      )}

      <form data-edit onSubmit={handleAdd} className="flex flex-wrap gap-2">
        <input
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder="Add a task…"
          className="flex-1 min-w-[10rem] text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-1.5"
        />
        <DateInput
          value={newDueDate}
          onChange={(e) => setNewDueDate(e.target.value)}
          className="text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1.5"
        />
        <select
          aria-label="Repeat"
          value={newRecurrence}
          onChange={(e) => setNewRecurrence(e.target.value as TaskRecurrence)}
          className="text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1.5"
        >
          {ALL_TASK_RECURRENCES.map((r) => (
            <option key={r} value={r}>
              {TASK_RECURRENCE_LABELS[r]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={adding || !newTitle.trim()}
          className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
        >
          Add
        </button>
      </form>
    </div>
  );
}
