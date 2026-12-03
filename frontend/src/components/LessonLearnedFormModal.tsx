import WorkbookFields, { initialWorkbookValues, workbookPayload, LESSON_WORKBOOK_FIELDS } from "../governance/WorkbookFields";
import { FormEvent, useState } from "react";
import RichTextArea from "./RichTextArea";
import { LessonLearned, LessonLearnedInput, LessonType } from "../types";
import { ALL_LESSON_TYPES, LESSON_TYPE_LABELS } from "../lessonMeta";

export type LessonSaveData = Partial<LessonLearnedInput> & { projectId?: string | null };

interface Props {
  lesson: LessonLearned | null;
  onClose: () => void;
  onSave: (data: LessonSaveData) => Promise<void>;
  // From the portfolio page: choose the project, or none for a general
  // lesson (which then takes its own asset type).
  projects?: { id: string; name: string }[];
  assetTypes?: string[];
}

const CATEGORY_SUGGESTIONS = [
  "Design",
  "Construction",
  "Commercial",
  "Stakeholder",
  "Safety",
  "Programme",
];

export default function LessonLearnedFormModal({ lesson, onClose, onSave, projects, assetTypes = [] }: Props) {
  const [projectId, setProjectId] = useState(lesson?.projectId ?? "");
  const [assetType, setAssetType] = useState(lesson?.assetType ?? "");
  const [workbook, setWorkbook] = useState(() => initialWorkbookValues(lesson, LESSON_WORKBOOK_FIELDS));
  const [type, setType] = useState<LessonType>(lesson?.type ?? "POSITIVE");
  const [title, setTitle] = useState(lesson?.title ?? "");
  const [category, setCategory] = useState(lesson?.category ?? "");
  const [description, setDescription] = useState(lesson?.description ?? "");
  const [recommendation, setRecommendation] = useState(lesson?.recommendation ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({
        ...workbookPayload(workbook, LESSON_WORKBOOK_FIELDS),
        type,
        title: title.trim(),
        category: category || null,
        description: description || null,
        recommendation: recommendation || null,
        ...(projects
          ? { projectId: projectId || null, assetType: projectId ? null : assetType.trim() || null }
          : {}),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save lesson");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex justify-end z-50 animate-fade-in">
      <div role="dialog" aria-modal="true" className="bg-white dark:bg-slate-900 shadow-xl w-full max-w-xl h-full overflow-y-auto animate-slide-in-right border-l border-slate-200 dark:border-slate-800">
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {lesson ? "Edit Lesson Learned" : "New Lesson Learned"}
          </h2>

          {error && (
            <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">
              {error}
            </div>
          )}

          {projects && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="min-w-0">
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Project
                </label>
                <select
                  value={projectId}
                  onChange={(e) => setProjectId(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
                >
                  <option value="">General (not one project)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
              </div>
              {!projectId && (
                <div className="min-w-0">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Asset Type
                  </label>
                  <input
                    list="lesson-asset-types"
                    value={assetType}
                    onChange={(e) => setAssetType(e.target.value)}
                    placeholder="e.g. Pump Station (optional)"
                    className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
                  />
                  <datalist id="lesson-asset-types">
                    {assetTypes.map((t) => <option key={t} value={t} />)}
                  </datalist>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2 min-w-0">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Title
              </label>
              <input
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Early contractor involvement saved 3 weeks"
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div className="min-w-0">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Type
              </label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as LessonType)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              >
                {ALL_LESSON_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {LESSON_TYPE_LABELS[t]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Category
            </label>
            <input
              list="lesson-category-suggestions"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="e.g. Construction"
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
            <datalist id="lesson-category-suggestions">
              {CATEGORY_SUGGESTIONS.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              What happened
            </label>
            <RichTextArea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Recommendation for future projects
            </label>
            <RichTextArea
              value={recommendation}
              onChange={(e) => setRecommendation(e.target.value)}
              rows={3}
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
          </div>

          <WorkbookFields
            title="Lessons Learnt Register (close-out)"
            intro="Each lesson comes back to the PSC for review of the recommendation before it is entered in Periscope."
            fields={LESSON_WORKBOOK_FIELDS}
            values={workbook}
            onChange={setWorkbook}
          />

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
              {saving ? "Saving…" : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
