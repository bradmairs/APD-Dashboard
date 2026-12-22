import { useMemo, useRef, useState } from "react";
import { previewText } from "../richText";
import FormattedText from "./FormattedText";
import { ShowMoreButton, useShowMore } from "./CollapsibleSection";
import {
  ActionImportItem,
  ActionImportPreview,
  ActionItem,
  ActionItemInput,
  Attachment,
  MeetingMinutes,
  MeetingMinutesInput,
  MinutesDocumentRead,
  Task,
  TaskInput,
} from "../types";
import { formatDate, formatFileSize } from "../format";
import { attachmentDownloadUrl } from "../api";
import MeetingMinutesFormModal from "./MeetingMinutesFormModal";
import type { MeetingActionImportResult } from "../api";
import ActionImportReviewModal from "./ActionImportReviewModal";
import MeetingActions, { MeetingItem, meetingItems } from "./MeetingActions";
import { useConfirm } from "../confirm/ConfirmContext";
import EmptyState from "./EmptyState";
import { Icon } from "./icons";

interface Props {
  projectName: string;
  // The project's manager: their actions go to Tasks, everyone else's to
  // Actions & Decisions.
  projectManager?: string | null;
  meetings: MeetingMinutes[];
  attachments: Attachment[];
  actionItems: ActionItem[];
  tasks: Task[];
  onCreate: (data: Partial<MeetingMinutesInput>) => Promise<MeetingMinutes>;
  onUpdate: (
    meeting: MeetingMinutes,
    data: Partial<MeetingMinutesInput>
  ) => Promise<MeetingMinutes>;
  onDelete: (meeting: MeetingMinutes) => Promise<void>;
  // Resolves with the actions found in a Word or PDF file.
  onUploadAttachment: (
    meetingId: string,
    file: File
  ) => Promise<ActionImportPreview | { error: string } | undefined>;
  // Adds, updates and closes what was ticked in the review.
  onImportActions: (
    meetingId: string,
    fileName: string,
    actions: ActionImportItem[]
  ) => Promise<MeetingActionImportResult>;
  onDeleteAttachment: (attachment: Attachment) => Promise<void>;
  onCreateAction: (data: Partial<ActionItemInput>) => Promise<void>;
  onUpdateTask: (task: Task, changes: Partial<TaskInput>) => Promise<void>;
  onUpdateAction: (action: ActionItem, changes: Partial<ActionItemInput>) => Promise<void>;
  // The actions in a file already attached, or in the meeting's own notes.
  onReadActions: (meetingId: string, attachmentId?: string) => Promise<ActionImportPreview>;
  onReadDocument: (file: File, onPage?: (page: number, pages: number) => void) => Promise<MinutesDocumentRead>;
}

// "Added 2 tasks for Alex and 3 actions for others. Updated 1 and closed 2 already on the project."
function importSummary(r: MeetingActionImportResult, manager: string | null): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const sentence = (verb: string, parts: (string | false)[], end = "") => {
    const some = parts.filter(Boolean) as string[];
    if (some.length === 0) return "";
    const last = some.pop();
    return `${verb} ${some.length ? `${some.join(", ")} and ` : ""}${last}${end}.`;
  };
  return [
    sentence("Added", [
      r.addedTasks.length > 0 && `${plural(r.addedTasks.length, "task")}${manager ? ` for ${manager}` : ""}`,
      r.addedActions.length > 0 && `${plural(r.addedActions.length, "action")}${manager ? " for others" : ""}`,
      r.addedDecisions.length > 0 && plural(r.addedDecisions.length, "decision"),
    ]),
    sentence(
      r.updated.length ? "Updated" : "Closed",
      [r.updated.length > 0 && String(r.updated.length), r.closed.length > 0 && `${r.updated.length ? "closed " : ""}${r.closed.length}`],
      " already on the project"
    ),
  ]
    .filter(Boolean)
    .join(" ");
}

const READABLE = /\.(docx|pdf)$/i;

// The attachments/actions sub-sections below are the "attach the record,
// track what it produced" half of this panel — filtered client-side from
// the project's full attachments/actionItems lists (already loaded for
// AttachmentsPanel/ActionsPanel) rather than fetched separately per
// meeting, since the project only ever has a handful of each.
function MeetingAttachments({
  meetingId,
  attachments,
  onUpload,
  onDelete,
  onFindActions,
}: {
  meetingId: string;
  attachments: Attachment[];
  onUpload: (meetingId: string, file: File) => Promise<unknown>;
  onDelete: (attachment: Attachment) => Promise<void>;
  onFindActions: (attachment: Attachment) => Promise<void>;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [reading, setReading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const linked = attachments.filter((a) => a.meetingMinutesId === meetingId);

  async function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await onUpload(meetingId, file);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function findActions(a: Attachment) {
    setReading(a.id);
    setError(null);
    try {
      await onFindActions(a);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read this file");
    } finally {
      setReading(null);
    }
  }

  return (
    <div>
      <div className="flex items-center justify-between mb-1">
        <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
          Attachments
        </div>
        <button
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading}
          className="text-xs text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
        >
          {uploading ? "Uploading…" : "+ Attach file"}
        </button>
        <input ref={fileInputRef} type="file" onChange={handleFileSelected} className="hidden" />
      </div>
      {error && (
        <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-xs rounded p-2 mb-1">
          {error}
        </div>
      )}
      {linked.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">No files attached.</p>
      ) : (
        <ul className="space-y-1">
          {linked.map((a) => (
            <li key={a.id} className="flex items-center justify-between text-xs">
              <a
                href={attachmentDownloadUrl(a.id)}
                className="text-blue-600 dark:text-blue-400 hover:underline truncate"
              >
                {a.originalName}
              </a>
              <span className="flex items-center gap-2 shrink-0 ml-2">
                {READABLE.test(a.originalName) && (
                  <button
                    data-edit
                    onClick={() => findActions(a)}
                    disabled={reading !== null}
                    title="Look for actions and decisions in this file"
                    className="text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-50"
                  >
                    {reading === a.id ? "Reading…" : "Find actions"}
                  </button>
                )}
                <span className="text-slate-500 dark:text-slate-400">
                  {formatFileSize(a.size)}
                </span>
                <button
                  onClick={() => onDelete(a)}
                  className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                  title="Delete"
                  aria-label="Delete"
                >
                  <Icon name="trash" className="w-4 h-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function MeetingMinutesPanel({
  projectName,
  projectManager,
  meetings,
  attachments,
  actionItems,
  tasks,
  onCreate,
  onUpdate,
  onDelete,
  onUploadAttachment,
  onImportActions,
  onDeleteAttachment,
  onCreateAction,
  onUpdateTask,
  onUpdateAction,
  onReadActions,
  onReadDocument,
}: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<MeetingMinutes | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  // After minutes are attached: the actions found in them, waiting to be
  // confirmed, and then a one-line notice of what happened.
  const [review, setReview] = useState<{ meetingId: string; preview: ActionImportPreview } | null>(
    null
  );
  const [importNotice, setImportNotice] = useState<{
    tone: "success" | "info" | "warning";
    message: string;
    items?: string[];
  } | null>(null);

  // Offers what was found for review, or says why there's nothing to offer.
  function offer(meetingId: string, preview: ActionImportPreview) {
    setImportNotice(null);
    if (preview.found === 0) {
      setImportNotice({
        tone: "info",
        message: `No actions found in ${preview.fileName}. They're read from tables with action and owner columns, lists under a heading like "Actions" or "Next steps", and lines starting "Action:".`,
      });
    } else setReview({ meetingId, preview });
  }

  // Every upload (the form's minutes document or + Attach file) goes
  // through here, so a document's actions are offered for review whichever
  // way it was attached.
  async function uploadAndReport(meetingId: string, file: File) {
    const result = await onUploadAttachment(meetingId, file);
    if (!result) return;
    if ("error" in result) {
      setImportNotice({ tone: "warning", message: `${result.error} (${file.name}). The file was still attached.` });
    } else offer(meetingId, result);
  }

  async function confirmImport(actions: ActionImportItem[]) {
    if (!review) return;
    const result = await onImportActions(review.meetingId, review.preview.fileName, actions);
    const changed = [...result.added, ...result.updated, ...result.closed];
    setImportNotice(
      changed.length > 0
        ? { tone: "success", message: importSummary(result, review.preview.manager), items: changed }
        : {
            tone: "info",
            message:
              result.skippedDuplicates > 0
                ? "Those actions are already on the project, so none were added."
                : "Nothing was added.",
          }
    );
    setReview(null);
  }

  function openCreate() {
    setEditing(null);
    setShowModal(true);
  }

  function openEdit(meeting: MeetingMinutes) {
    setEditing(meeting);
    setShowModal(true);
  }

  async function handleSave(data: Partial<MeetingMinutesInput>): Promise<MeetingMinutes> {
    const saved = editing ? await onUpdate(editing, data) : await onCreate(data);
    setShowModal(false);
    setEditing(null);
    return saved;
  }

  const confirm = useConfirm();

  async function handleDelete(meeting: MeetingMinutes) {
    if (
      !await confirm(
        "Delete these meeting minutes? Any attached files will be deleted too (linked actions are kept). It stays in the recycle bin for 30 days."
      )
    )
      return;
    await onDelete(meeting);
  }

  const sorted = useMemo(
    () => [...meetings].sort((a, b) => new Date(b.meetingDate).getTime() - new Date(a.meetingDate).getTime()),
    [meetings]
  );
  const byMeeting = useMemo(() => meetingItems(tasks, actionItems, projectManager), [tasks, actionItems, projectManager]);

  // What meetings before this one left open.
  function openBefore(meeting: MeetingMinutes): MeetingItem[] {
    return sorted
      .filter((m) => m.id !== meeting.id && m.meetingDate < meeting.meetingDate)
      .flatMap((m) => (byMeeting.get(m.id) ?? []).filter((i) => !i.done && !i.decision));
  }

  const [query, setQuery] = useState("");
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matching = words.length
    ? sorted.filter((m) => {
        const text = [m.title, m.meetingType, m.location, m.attendees, m.summary, m.notes, formatDate(m.meetingDate), ...(byMeeting.get(m.id) ?? []).map((i) => i.title)]
          .join(" ")
          .toLowerCase();
        return words.every((w) => text.includes(w));
      })
    : sorted;

  // The minutes as a formatted PDF (bold, lists etc. kept), with the
  // decisions and actions from this meeting listed at the end.
  async function downloadPdf(meeting: MeetingMinutes) {
    // Loaded only when needed: the PDF library is large.
    const { buildMeetingMinutesPdf } = await import("../meetingMinutesPdf");
    const blob = buildMeetingMinutesPdf(projectName, {
      title: meeting.title,
      meetingDate: meeting.meetingDate,
      meetingType: meeting.meetingType,
      location: meeting.location,
      attendees: meeting.attendees,
      summary: meeting.summary,
      notes: meeting.notes,
      items: byMeeting.get(meeting.id) ?? [],
      // Only the latest minutes say what's open now from the ones before.
      earlier: meeting.id === sorted[0]?.id ? openBefore(meeting) : [],
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `meeting-minutes-${meeting.meetingDate.slice(0, 10)}${
      meeting.title ? `-${meeting.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}` : ""
    }.pdf`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const shown = useShowMore(matching);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2 flex-wrap">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Meeting Minutes
          </h2>
          {meetings.length > 0 && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {meetings.length} recorded
            </span>
          )}
        </div>
        <button data-edit
          onClick={openCreate}
          className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
        >
          + New Meeting
        </button>
      </div>

      {importNotice && (
        <ActionImportNotice notice={importNotice} onDismiss={() => setImportNotice(null)} />
      )}

      {review && (
        <ActionImportReviewModal
          preview={review.preview}
          onConfirm={confirmImport}
          onClose={() => {
            setReview(null);
            setImportNotice({
              tone: "info",
              message: `Nothing added from ${review.preview.fileName}.`,
            });
          }}
        />
      )}

      {meetings.length === 0 ? (
        <EmptyState icon="message" text="No meeting minutes recorded yet." addLabel="New Meeting" onAdd={openCreate} />
      ) : (
        <>
          {(meetings.length > 4 || query) && (
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search the minutes…"
              aria-label="Search the minutes"
              className="w-full sm:w-72 mb-1 rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-1.5 text-sm"
            />
          )}
          {matching.length === 0 && (
            <p className="text-sm text-slate-500 dark:text-slate-400 py-3">No minutes match "{query}".</p>
          )}
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {shown.visible.map((meeting) => {
              const isExpanded = expandedId === meeting.id;
              const items = byMeeting.get(meeting.id) ?? [];
              const actions = items.filter((i) => !i.decision);
              const open = actions.filter((i) => !i.done).length;
              return (
                <li key={meeting.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : meeting.id)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        {meeting.title && (
                          <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                            {meeting.title}
                          </span>
                        )}
                        <span
                          className={
                            meeting.title
                              ? "text-xs text-slate-500 dark:text-slate-400"
                              : "text-sm font-medium text-slate-900 dark:text-slate-100"
                          }
                        >
                          {formatDate(meeting.meetingDate)}
                        </span>
                        {meeting.meetingType && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400">
                            {meeting.meetingType}
                          </span>
                        )}
                        {meeting.location && (
                          <span className="text-xs text-slate-500 dark:text-slate-400">
                            {meeting.location}
                          </span>
                        )}
                        {actions.length > 0 && (
                          <span
                            className={`text-xs px-2 py-0.5 rounded-full ${
                              open
                                ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
                                : "bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300"
                            }`}
                          >
                            {open ? `${open} open action${open === 1 ? "" : "s"}` : "All actions done"}
                          </span>
                        )}
                      </div>
                      {meeting.summary && (
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                          {previewText(meeting.summary)}
                        </p>
                      )}
                    </button>
                    <div className="flex items-center gap-2 shrink-0 pt-0.5">
                      <button
                        onClick={() => downloadPdf(meeting)}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                        title="Download these minutes as a formatted PDF"
                      >
                        PDF
                      </button>
                      <button
                        onClick={() => openEdit(meeting)}
                        className="icon-btn"
                        title="Edit"
                        aria-label="Edit"
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(meeting)}
                        className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                        title="Delete"
                        aria-label="Delete"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="mt-3 space-y-3 text-sm border-t border-slate-100 dark:border-slate-700 pt-3">
                      {meeting.attendees && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Attendees
                          </div>
                          <p className="text-slate-700 dark:text-slate-300">{meeting.attendees}</p>
                        </div>
                      )}
                      {meeting.summary && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Summary
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={meeting.summary} />
                        </div>
                      )}
                      {meeting.notes && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Notes
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={meeting.notes} />
                        </div>
                      )}

                      <MeetingAttachments
                        meetingId={meeting.id}
                        attachments={attachments}
                        onUpload={uploadAndReport}
                        onDelete={onDeleteAttachment}
                        onFindActions={async (a) => offer(meeting.id, await onReadActions(meeting.id, a.id))}
                      />

                      <MeetingActions
                        meeting={meeting}
                        items={items}
                        earlier={meeting.id === sorted[0]?.id ? openBefore(meeting) : []}
                        onCreateAction={onCreateAction}
                        onUpdateTask={onUpdateTask}
                        onUpdateAction={onUpdateAction}
                        onFindInNotes={async () => offer(meeting.id, await onReadActions(meeting.id))}
                      />

                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Recorded by {meeting.recordedByName}
                        {meeting.nextMeetingDate &&
                          ` · Next meeting ${formatDate(meeting.nextMeetingDate)}`}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <ShowMoreButton state={shown} noun="meetings" />
        </>
      )}

      {showModal && (
        <MeetingMinutesFormModal
          meeting={editing}
          onClose={() => {
            setShowModal(false);
            setEditing(null);
          }}
          onSave={handleSave}
          onReadDocument={onReadDocument}
          onUploadAttachment={async (meetingId, file) => {
            // The form has closed by now, so a failure is shown here.
            try {
              await uploadAndReport(meetingId, file);
            } catch (err) {
              const why = err instanceof Error ? err.message : "Upload failed";
              setImportNotice({ tone: "warning", message: `The meeting was saved, but ${file.name} wasn't attached: ${why}` });
            }
          }}
        />
      )}
    </div>
  );
}

// What happened after minutes were attached and reviewed.
function ActionImportNotice({
  notice,
  onDismiss,
}: {
  notice: { tone: "success" | "info" | "warning"; message: string; items?: string[] };
  onDismiss: () => void;
}) {
  const tone = {
    success: "bg-green-50 dark:bg-green-900/30 text-green-800 dark:text-green-300",
    info: "bg-slate-50 dark:bg-slate-700/50 text-slate-700 dark:text-slate-300",
    warning: "bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300",
  }[notice.tone];
  return (
    <div className={`mb-3 text-sm rounded p-3 ${tone}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p>{notice.message}</p>
          {notice.items && notice.items.length > 0 && (
            <ul className="list-disc pl-5 mt-1 text-xs space-y-0.5">
              {notice.items.map((title, i) => (
                <li key={i}>{title}</li>
              ))}
            </ul>
          )}
        </div>
        <button onClick={onDismiss} className="text-xs hover:underline shrink-0" aria-label="Dismiss">
          ✕
        </button>
      </div>
    </div>
  );
}
