import { FormEvent, useRef, useState } from "react";
import RichTextArea from "./RichTextArea";
import { MeetingMinutes, MeetingMinutesInput, MinutesDocumentRead } from "../types";
import DateInput from "./DateInput";

interface Props {
  meeting: MeetingMinutes | null;
  onClose: () => void;
  onSave: (data: Partial<MeetingMinutesInput>) => Promise<MeetingMinutes>;
  // Reads a Word or PDF minutes document, to fill in the form from it.
  onReadDocument: (file: File, onPage?: (page: number, pages: number) => void) => Promise<MinutesDocumentRead>;
  onUploadAttachment: (meetingId: string, file: File) => Promise<unknown>;
}

// The Type dropdown's options. Anything else can still be typed in via
// "Other", and a meeting saved with a type not in this list shows as that custom type.
const MEETING_TYPES = [
  "General Meeting",
  "Progress Meeting",
  "Project Kick-off / Start-up Meeting",
  "Project Control Group (PCG)",
  "Steering Committee",
  "Workshop",
  "Design Workshop",
  "Risk Workshop",
  "Safety in Design Workshop",
  "Value Engineering Workshop",
  "Design Review",
  "Site Meeting",
  "Pre-start Meeting",
  "Client Meeting",
  "Contractor Meeting",
  "Stakeholder Meeting",
  "Community Meeting",
  "Internal Team Meeting",
  "Commissioning Meeting",
  "Handover Meeting",
  "Close-out / Lessons Learned Meeting",
];

const OTHER_MEETING_TYPE = "__other__";

function toDateInputValue(value: string | null): string {
  return value ? value.substring(0, 10) : "";
}

export default function MeetingMinutesFormModal({
  meeting,
  onClose,
  onSave,
  onReadDocument,
  onUploadAttachment,
}: Props) {
  const [startDate] = useState(
    () => toDateInputValue(meeting?.meetingDate ?? null) || new Date().toISOString().substring(0, 10)
  );
  const [meetingDate, setMeetingDate] = useState(startDate);
  const [title, setTitle] = useState(meeting?.title ?? "");
  const [meetingType, setMeetingType] = useState(meeting?.meetingType ?? "");
  // True when the type isn't one of MEETING_TYPES, so it's typed in instead.
  const [customMeetingType, setCustomMeetingType] = useState(
    !!meeting?.meetingType && !MEETING_TYPES.includes(meeting.meetingType)
  );
  const [location, setLocation] = useState(meeting?.location ?? "");
  const [attendees, setAttendees] = useState(meeting?.attendees ?? "");
  const [summary, setSummary] = useState(meeting?.summary ?? "");
  const [nextMeetingDate, setNextMeetingDate] = useState(
    toDateInputValue(meeting?.nextMeetingDate ?? null)
  );
  const [notes, setNotes] = useState(meeting?.notes ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [minutesFile, setMinutesFile] = useState<File | null>(null);

  // The fields as they are when the document has been read, not when it was chosen.
  const now = useRef({ title, meetingDate, meetingType, location, attendees, summary, nextMeetingDate, notes });
  now.current = { title, meetingDate, meetingType, location, attendees, summary, nextMeetingDate, notes };
  // What the chosen document filled in, so a second document (or the wrong
  // one, swapped) replaces that but never something typed.
  const filled = useRef<Partial<Record<keyof typeof now.current, string>>>({});
  const [reading, setReading] = useState(false);
  const [scan, setScan] = useState<{ page: number; pages: number } | null>(null);
  const [readNote, setReadNote] = useState<{ ok: boolean; text: string } | null>(null);
  const latestFile = useRef<File | null>(null);

  // Fills in whatever is still blank from the minutes document.
  async function chooseFile(file: File | null) {
    setMinutesFile(file);
    latestFile.current = file;
    setReadNote(null);
    if (!file || !/\.(docx|pdf)$/i.test(file.name)) return;
    setScan(null);
    setReading(true);
    try {
      const { details, actions, decisions } = await onReadDocument(file, (page, pages) => {
        if (latestFile.current === file && pages) setScan({ page, pages });
      });
      if (latestFile.current !== file) return;
      const names: string[] = [];
      const fill = (name: string, field: keyof typeof now.current, found: string | null, set: (v: string) => void, blank = "") => {
        const current = now.current[field];
        const untouched = current === blank || current === filled.current[field];
        if (!untouched || current === (found ?? blank)) return;
        // Nothing in this document: don't leave the last one's details behind.
        set(found ?? blank);
        if (!found) return;
        filled.current[field] = found;
        names.push(name);
      };
      fill("title", "title", details.title, setTitle);
      // A new meeting starts on today's date, which counts as blank.
      if (!meeting) fill("date", "meetingDate", details.meetingDate, setMeetingDate, startDate);
      fill("type", "meetingType", details.meetingType, (v) => {
        setMeetingType(v);
        setCustomMeetingType(!!v && !MEETING_TYPES.includes(v));
      });
      fill("location", "location", details.location, setLocation);
      fill("attendees", "attendees", details.attendees, setAttendees);
      fill("summary", "summary", details.summary, setSummary);
      fill("next meeting date", "nextMeetingDate", details.nextMeetingDate, setNextMeetingDate);
      fill("notes", "notes", details.notes, setNotes);
      const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
      const counts = [actions && plural(actions, "action"), decisions && plural(decisions, "decision")].filter(Boolean).join(" and ");
      setReadNote({
        ok: names.length > 0 || !!counts,
        text: [
          names.length
            ? `Filled in the ${names.length > 1 ? `${names.slice(0, -1).join(", ")} and ` : ""}${names[names.length - 1]}. Check them before saving.`
            : meeting
              ? "Nothing new to fill in: what you've already entered is kept."
              : "Couldn't pick out the details from this document, so fill them in below.",
          counts ? `Found ${counts} to check after you save.` : "",
        ]
          .filter(Boolean)
          .join(" "),
      });
    } catch (err) {
      if (latestFile.current !== file) return;
      setReadNote({ ok: false, text: err instanceof Error ? err.message : "Couldn't read this document" });
    } finally {
      if (latestFile.current === file) setReading(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const saved = await onSave({
        title: title.trim() || null,
        meetingDate: new Date(meetingDate).toISOString(),
        meetingType: meetingType || null,
        location: location || null,
        attendees: attendees || null,
        summary: summary || null,
        nextMeetingDate: nextMeetingDate ? new Date(nextMeetingDate).toISOString() : null,
        notes: notes || null,
      });

      if (minutesFile) {
        await onUploadAttachment(saved.id, minutesFile);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save meeting minutes");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex justify-end z-50 animate-fade-in">
      <div role="dialog" aria-modal="true" className="bg-white dark:bg-slate-900 shadow-xl w-full max-w-xl h-full overflow-y-auto animate-slide-in-right border-l border-slate-200 dark:border-slate-800">
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {meeting ? "Edit Meeting Minutes" : "New Meeting Minutes"}
          </h2>

          {error && (
            <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Attach Minutes Document (PDF or Word)
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx"
              onChange={(e) => void chooseFile(e.target.files?.[0] ?? null)}
              className="w-full text-sm text-slate-700 dark:text-slate-300 file:mr-2 file:py-1.5 file:px-3 file:rounded file:border-0 file:text-sm file:bg-slate-100 dark:file:bg-slate-700 file:text-slate-700 dark:file:text-slate-300"
            />
            {reading || readNote ? (
              <p
                role="status"
                className={`text-xs mt-2 rounded p-2 ${
                  reading
                    ? "bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-300"
                    : readNote!.ok
                      ? "bg-green-50 dark:bg-green-900/30 text-green-800 dark:text-green-300"
                      : "bg-amber-50 dark:bg-amber-900/30 text-amber-800 dark:text-amber-300"
                }`}
              >
                {reading
                  ? scan
                    ? `This is a scan, so its words are being recognised. That takes a few seconds a page: ${scan.page} of ${scan.pages} done…`
                    : "Reading the document…"
                  : readNote!.text}
              </p>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Optional. Choose a Word (.docx) or PDF file first and the form below is filled in from it.
                Its actions and decisions are listed for you to check after you save.
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Meeting Title
            </label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Optional — e.g. Stage 2 handover planning"
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="min-w-0">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Meeting Date
              </label>
              <DateInput
                required
                value={meetingDate}
                onChange={(e) => setMeetingDate(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Type
              </label>
              <select
                value={customMeetingType ? OTHER_MEETING_TYPE : meetingType}
                onChange={(e) => {
                  if (e.target.value === OTHER_MEETING_TYPE) {
                    setCustomMeetingType(true);
                    setMeetingType("");
                  } else {
                    setCustomMeetingType(false);
                    setMeetingType(e.target.value);
                  }
                }}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              >
                <option value="">Select type…</option>
                {MEETING_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
                <option value={OTHER_MEETING_TYPE}>Other…</option>
              </select>
              {customMeetingType && (
                <input
                  value={meetingType}
                  onChange={(e) => setMeetingType(e.target.value)}
                  placeholder="Type of meeting"
                  autoFocus
                  className="mt-2 w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
                />
              )}
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Location
              </label>
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Optional"
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Attendees
            </label>
            <input
              value={attendees}
              onChange={(e) => setAttendees(e.target.value)}
              placeholder="Comma-separated names"
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Summary
            </label>
            <RichTextArea
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              rows={4}
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Next Meeting Date
            </label>
            <DateInput
              value={nextMeetingDate}
              onChange={(e) => setNextMeetingDate(e.target.value)}
              className="w-full sm:w-1/2 rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Notes
            </label>
            <RichTextArea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={14}
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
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
              disabled={saving || reading}
              className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
