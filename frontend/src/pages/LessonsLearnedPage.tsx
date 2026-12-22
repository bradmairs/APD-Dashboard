import { useEffect, useMemo, useState } from "react";
import FormattedText from "../components/FormattedText";
import { Link } from "react-router";
import {
  createGeneralLessonLearned,
  createLessonLearned,
  deleteLessonLearned,
  getAllLessonsLearned,
  getProjects,
  updateLessonLearned,
} from "../api";
import { LessonLearned, LessonType, Project } from "../types";
import { ALL_LESSON_TYPES, LESSON_TYPE_COLORS, LESSON_TYPE_LABELS } from "../lessonMeta";
import AppLayout from "../components/AppLayout";
import LessonLearnedFormModal, { LessonSaveData } from "../components/LessonLearnedFormModal";
import { useAuth } from "../auth/AuthContext";
import { useConfirm } from "../confirm/ConfirmContext";
import { formatDate } from "../format";
import { Icon } from "../components/icons";

const GENERAL = "__general";

// A project lesson takes its project's asset type; a general one its own.
export function lessonAssetType(lesson: LessonLearned): string | null {
  return lesson.project ? lesson.project.assetType : lesson.assetType ?? null;
}

const select =
  "rounded-full border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-3 py-1.5 text-sm max-w-[14rem]";

function uniqueSorted(values: (string | null | undefined)[]): string[] {
  return Array.from(new Set(values.filter((v): v is string => !!v && !!v.trim()))).sort((a, b) =>
    a.localeCompare(b)
  );
}

export default function LessonsLearnedPage() {
  const { user } = useAuth();
  const confirm = useConfirm();
  const canEdit = user?.role !== "VIEWER";
  const [lessons, setLessons] = useState<LessonLearned[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [typeFilter, setTypeFilter] = useState<LessonType | "ALL">("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [assetFilter, setAssetFilter] = useState("ALL");
  const [projectFilter, setProjectFilter] = useState("ALL");
  const [managerFilter, setManagerFilter] = useState("ALL");
  const [yearFilter, setYearFilter] = useState("ALL");
  const [ownerFilter, setOwnerFilter] = useState("ALL");
  const [pscFilter, setPscFilter] = useState<"ALL" | "YES" | "NO">("ALL");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<LessonLearned | null>(null);
  const [showForm, setShowForm] = useState(false);

  async function load() {
    const [l, p] = await Promise.all([getAllLessonsLearned(), getProjects()]);
    setLessons(l);
    setProjects(p);
  }

  useEffect(() => {
    load()
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load lessons learned")
      )
      .finally(() => setLoading(false));
  }, []);

  const categories = useMemo(() => uniqueSorted(lessons.map((l) => l.category)), [lessons]);
  const assetTypes = useMemo(
    () => uniqueSorted([...lessons.map(lessonAssetType), ...projects.map((p) => p.assetType)]),
    [lessons, projects]
  );
  const lessonProjects = useMemo(() => {
    const map = new Map<string, string>();
    for (const l of lessons) if (l.project) map.set(l.project.id, l.project.name);
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [lessons]);
  const managers = useMemo(() => uniqueSorted(lessons.map((l) => l.project?.projectManager)), [lessons]);
  const owners = useMemo(() => uniqueSorted(lessons.map((l) => l.ownerName)), [lessons]);
  const years = useMemo(
    () => uniqueSorted(lessons.map((l) => l.createdAt.slice(0, 4))).reverse(),
    [lessons]
  );

  const filtered = useMemo(() => {
    return lessons.filter((lesson) => {
      if (typeFilter !== "ALL" && lesson.type !== typeFilter) return false;
      if (categoryFilter !== "ALL" && lesson.category !== categoryFilter) return false;
      if (assetFilter !== "ALL" && lessonAssetType(lesson) !== assetFilter) return false;
      if (projectFilter === GENERAL && lesson.project) return false;
      if (projectFilter !== "ALL" && projectFilter !== GENERAL && lesson.project?.id !== projectFilter) return false;
      if (managerFilter !== "ALL" && lesson.project?.projectManager !== managerFilter) return false;
      if (yearFilter !== "ALL" && !lesson.createdAt.startsWith(yearFilter)) return false;
      if (ownerFilter !== "ALL" && lesson.ownerName !== ownerFilter) return false;
      if (pscFilter === "YES" && !lesson.pscReviewed) return false;
      if (pscFilter === "NO" && lesson.pscReviewed) return false;
      if (search.trim()) {
        const q = search.toLowerCase();
        const haystack = `${lesson.title} ${lesson.description ?? ""} ${
          lesson.recommendation ?? ""
        } ${lesson.project?.name ?? "general"} ${lessonAssetType(lesson) ?? ""} ${lesson.category ?? ""}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [lessons, typeFilter, categoryFilter, assetFilter, projectFilter, managerFilter, yearFilter, ownerFilter, pscFilter, search]);

  const filtersOn =
    typeFilter !== "ALL" || categoryFilter !== "ALL" || assetFilter !== "ALL" || projectFilter !== "ALL" ||
    managerFilter !== "ALL" || yearFilter !== "ALL" || ownerFilter !== "ALL" || pscFilter !== "ALL" || !!search.trim();

  function clearFilters() {
    setTypeFilter("ALL");
    setCategoryFilter("ALL");
    setAssetFilter("ALL");
    setProjectFilter("ALL");
    setManagerFilter("ALL");
    setYearFilter("ALL");
    setOwnerFilter("ALL");
    setPscFilter("ALL");
    setSearch("");
  }

  async function handleSave(data: LessonSaveData) {
    if (editing) {
      await updateLessonLearned(editing.id, data, editing);
    } else if (data.projectId) {
      const { projectId, ...rest } = data;
      await createLessonLearned(projectId, rest);
    } else {
      await createGeneralLessonLearned(data);
    }
    setShowForm(false);
    setEditing(null);
    await load();
  }

  async function handleDelete(lesson: LessonLearned) {
    if (!(await confirm(`Delete the lesson "${lesson.title}"? It stays in the recycle bin for 30 days.`))) return;
    await deleteLessonLearned(lesson.id);
    await load();
  }

  return (
    <AppLayout
      title="Lessons Learned"
      subtitle="Searchable across every project in the portfolio, plus general lessons"
    >
      <div className="space-y-6">
        {error && (
          <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-3">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center sm:justify-between">
            <div className="flex gap-2 flex-wrap">
              {(["ALL", ...ALL_LESSON_TYPES] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setTypeFilter(t)}
                  className={`px-3 py-1.5 text-sm rounded-full border ${
                    typeFilter === t
                      ? "bg-slate-900 text-white border-slate-900 dark:bg-slate-100 dark:text-slate-900 dark:border-slate-100"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-300 dark:border-slate-600"
                  }`}
                >
                  {t === "ALL" ? "All" : LESSON_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search lessons, projects…"
                className="w-full sm:w-72 rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-3 py-2 text-sm"
              />
              {canEdit && (
                <button data-edit
                  onClick={() => {
                    setEditing(null);
                    setShowForm(true);
                  }}
                  className="shrink-0 px-3 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
                >
                  + New lesson
                </button>
              )}
            </div>
          </div>

          <div className="flex gap-2 flex-wrap items-center">
            <select aria-label="Asset type" value={assetFilter} onChange={(e) => setAssetFilter(e.target.value)} className={select}>
              <option value="ALL">All asset types</option>
              {assetTypes.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
            <select aria-label="Project" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} className={select}>
              <option value="ALL">All projects &amp; general</option>
              <option value={GENERAL}>General lessons only</option>
              {lessonProjects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            {categories.length > 0 && (
              <select aria-label="Category" value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className={select}>
                <option value="ALL">All categories</option>
                {categories.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            )}
            {managers.length > 0 && (
              <select aria-label="Project manager" value={managerFilter} onChange={(e) => setManagerFilter(e.target.value)} className={select}>
                <option value="ALL">All project managers</option>
                {managers.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            )}
            {years.length > 1 && (
              <select aria-label="Year" value={yearFilter} onChange={(e) => setYearFilter(e.target.value)} className={select}>
                <option value="ALL">Any year</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            )}
            {owners.length > 0 && (
              <select aria-label="Owner" value={ownerFilter} onChange={(e) => setOwnerFilter(e.target.value)} className={select}>
                <option value="ALL">Any owner</option>
                {owners.map((o) => <option key={o} value={o}>{o}</option>)}
              </select>
            )}
            <select aria-label="PSC review" value={pscFilter} onChange={(e) => setPscFilter(e.target.value as "ALL" | "YES" | "NO")} className={select}>
              <option value="ALL">PSC review: any</option>
              <option value="YES">Reviewed by PSC</option>
              <option value="NO">Not yet reviewed</option>
            </select>
            <span className="text-sm text-slate-500 dark:text-slate-400">
              {filtered.length} of {lessons.length}
            </span>
            {filtersOn && (
              <button onClick={clearFilters} className="text-sm text-blue-600 dark:text-blue-400 hover:underline">
                Clear filters
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <div className="text-center text-slate-500 dark:text-slate-400 py-12">
            Loading…
          </div>
        ) : filtered.length === 0 ? (
          <div className="text-center text-slate-500 dark:text-slate-400 py-12 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            {lessons.length === 0 ? "No lessons learned yet." : "No lessons match the current filters."}
          </div>
        ) : (
          <ul className="space-y-3">
            {filtered.map((lesson) => {
              const asset = lessonAssetType(lesson);
              return (
                <li
                  key={lesson.id}
                  className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <span className={`text-xs px-2 py-0.5 rounded-full ${LESSON_TYPE_COLORS[lesson.type]}`}>
                        {LESSON_TYPE_LABELS[lesson.type]}
                      </span>
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">{lesson.title}</span>
                      {lesson.category && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                          {lesson.category}
                        </span>
                      )}
                      {lesson.pscReviewed && (
                        <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-300">
                          PSC reviewed
                        </span>
                      )}
                    </div>
                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => {
                            setEditing(lesson);
                            setShowForm(true);
                          }}
                          className="icon-btn"
                          title="Edit"
                          aria-label={`Edit ${lesson.title}`}
                        >
                          <Icon name="edit" className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleDelete(lesson)}
                          className="icon-btn hover:!text-red-600 dark:hover:!text-red-400"
                          title="Delete"
                          aria-label={`Delete ${lesson.title}`}
                        >
                          <Icon name="trash" className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="text-xs mt-1 text-slate-500 dark:text-slate-400">
                    {lesson.project ? (
                      <Link to={`/projects/${lesson.project.id}?tab=site&section=lessons-learned`} className="text-blue-600 dark:text-blue-400 hover:underline">
                        {lesson.project.name}
                      </Link>
                    ) : (
                      <span className="font-medium text-slate-600 dark:text-slate-300">General lesson</span>
                    )}
                    {asset && ` · ${asset}`}
                    {lesson.project?.projectManager && ` · PM ${lesson.project.projectManager}`}
                    {` · ${lesson.createdByName}, ${formatDate(lesson.createdAt)}`}
                  </div>

                  {lesson.description && (
                    <FormattedText className="text-sm text-slate-700 dark:text-slate-300 mt-2" text={lesson.description} />
                  )}
                  {lesson.recommendation && (
                    <div className="mt-2 text-sm">
                      <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                        Recommendation:{" "}
                      </span>
                      <FormattedText className="text-slate-700 dark:text-slate-300" text={lesson.recommendation} />
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {showForm && (
        <LessonLearnedFormModal
          lesson={editing}
          projects={projects.map((p) => ({ id: p.id, name: p.name }))}
          assetTypes={assetTypes}
          onClose={() => {
            setShowForm(false);
            setEditing(null);
          }}
          onSave={handleSave}
        />
      )}
    </AppLayout>
  );
}

