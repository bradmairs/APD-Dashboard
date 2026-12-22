import { useState } from "react";
import FormattedText from "./FormattedText";
import { ShowMoreButton, useShowMore } from "./CollapsibleSection";
import { LessonLearned, LessonLearnedInput } from "../types";
import { LESSON_TYPE_COLORS, LESSON_TYPE_LABELS } from "../lessonMeta";
import LessonLearnedFormModal from "./LessonLearnedFormModal";
import { useConfirm } from "../confirm/ConfirmContext";
import AutoExportCsvButton from "./AutoExportCsvButton";
import EmptyState from "./EmptyState";
import { Icon } from "./icons";

interface Props {
  lessons: LessonLearned[];
  onCreate: (data: Partial<LessonLearnedInput>) => Promise<void>;
  onUpdate: (lesson: LessonLearned, data: Partial<LessonLearnedInput>) => Promise<void>;
  onDelete: (lesson: LessonLearned) => Promise<void>;
}

export default function LessonsLearnedPanel({
  lessons,
  onCreate,
  onUpdate,
  onDelete,
}: Props) {
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<LessonLearned | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  function openCreate() {
    setEditing(null);
    setShowModal(true);
  }

  function openEdit(lesson: LessonLearned) {
    setEditing(lesson);
    setShowModal(true);
  }

  async function handleSave(data: Partial<LessonLearnedInput>) {
    if (editing) {
      await onUpdate(editing, data);
    } else {
      await onCreate(data);
    }
    setShowModal(false);
    setEditing(null);
  }

  const confirm = useConfirm();

  async function handleDelete(lesson: LessonLearned) {
    if (!await confirm(`Delete "${lesson.title}"? It stays in the recycle bin for 30 days.`)) return;
    await onDelete(lesson);
  }

  const shown = useShowMore(lessons);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Lessons Learned
        </h2>
        <div className="flex items-center gap-2">
          <AutoExportCsvButton filename="lessons-learned" rows={lessons} />
          <button data-edit
            onClick={openCreate}
            className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            + New Lesson
          </button>
        </div>
      </div>

      {lessons.length === 0 ? (
        <EmptyState icon="book" text="No lessons logged yet." addLabel="New Lesson" onAdd={openCreate} />
      ) : (
        <>
          <ul className="divide-y divide-slate-100 dark:divide-slate-700">
            {shown.visible.map((lesson) => {
              const isExpanded = expandedId === lesson.id;
              return (
                <li key={lesson.id} className="py-3">
                  <div className="flex items-start justify-between gap-3">
                    <button
                      onClick={() => setExpandedId(isExpanded ? null : lesson.id)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`text-xs px-2 py-0.5 rounded-full ${LESSON_TYPE_COLORS[lesson.type]}`}
                        >
                          {LESSON_TYPE_LABELS[lesson.type]}
                        </span>
                        <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                          {lesson.title}
                        </span>
                      </div>
                      {(lesson.category || lesson.ownerName || lesson.dueDate || lesson.periscopeRef) && (
                        <div className="mt-1 text-xs text-slate-500 dark:text-slate-400 flex flex-wrap gap-x-3">
                          {lesson.category && <span>{lesson.category}</span>}
                          {lesson.ownerName && <span>Owner: {lesson.ownerName}</span>}
                          {lesson.dueDate && <span>Due {new Date(lesson.dueDate).toLocaleDateString("en-AU")}</span>}
                          {lesson.periscopeRef && <span>Periscope {lesson.periscopeRef}</span>}
                          {lesson.pscReviewed && <span>PSC reviewed</span>}
                        </div>
                      )}
                    </button>
                    <div className="flex items-center gap-2 shrink-0 pt-0.5">
                      <button
                        onClick={() => openEdit(lesson)}
                        className="icon-btn"
                        title="Edit"
                        aria-label="Edit"
                      >
                        <Icon name="edit" className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => handleDelete(lesson)}
                        className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                        title="Delete"
                        aria-label="Delete"
                      >
                        <Icon name="trash" className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (lesson.description || lesson.recommendation) && (
                    <div className="mt-3 space-y-3 text-sm border-t border-slate-100 dark:border-slate-700 pt-3">
                      {lesson.description && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            What happened
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={lesson.description} />
                        </div>
                      )}
                      {lesson.recommendation && (
                        <div>
                          <div className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                            Recommendation
                          </div>
                          <FormattedText className="text-slate-700 dark:text-slate-300" text={lesson.recommendation} />
                        </div>
                      )}
                      <div className="text-xs text-slate-500 dark:text-slate-400">
                        Logged by {lesson.createdByName}
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
          <ShowMoreButton state={shown} noun="lessons" />
        </>
      )}

      {showModal && (
        <LessonLearnedFormModal
          lesson={editing}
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
