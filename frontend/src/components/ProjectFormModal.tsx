import { FormEvent, useEffect, useState } from "react";
import RichTextArea from "./RichTextArea";
import { CopyPart, Project, ProjectInput, ProjectStart, ProjectStatus, TaskTemplate, UserOption } from "../types";
import { ALL_STATUSES, STATUS_LABELS } from "../statusMeta";
import { getProjects, getUserOptions } from "../api";
import { useAuth } from "../auth/AuthContext";
import { templateContents } from "../templateContents";
import DateInput from "./DateInput";
import { getTaskTemplates } from "../api";

// Select value for a project whose manager was typed in before managers were
// picked from the user list and doesn't match a user — leaving it selected
// keeps that name as it is.
const UNLINKED_MANAGER = "__unlinked__";

interface Props {
  project: Project | null;
  onClose: () => void;
  // start: the template or project a new one is filled in from.
  onSave: (data: Partial<ProjectInput>, start?: ProjectStart) => Promise<void>;
}

function toDateInputValue(value: string | null): string {
  if (!value) return "";
  return value.substring(0, 10);
}

export default function ProjectFormModal({ project, onClose, onSave }: Props) {
  const { user } = useAuth();
  const [name, setName] = useState(project?.name ?? "");
  const [description, setDescription] = useState(project?.description ?? "");
  const [assetType, setAssetType] = useState(project?.assetType ?? "");
  const [status, setStatus] = useState<ProjectStatus>(
    project?.status ?? "PLANNING"
  );
  const [projectNumber, setProjectNumber] = useState(project?.projectNumber ?? "");
  const [bpRefNo, setBpRefNo] = useState(project?.bpRefNo ?? "");
  // A new project defaults to whoever is creating it.
  const [projectManagerId, setProjectManagerId] = useState(
    project
      ? project.projectManagerId ?? (project.projectManager ? UNLINKED_MANAGER : "")
      : user?.id ?? ""
  );
  const [userOptions, setUserOptions] = useState<UserOption[] | null>(null);
  const [projectDirector, setProjectDirector] = useState(
    project?.projectDirector ?? ""
  );
  const [projectSponsor, setProjectSponsor] = useState(
    project?.projectSponsor ?? ""
  );
  const [location, setLocation] = useState(project?.location ?? "");
  const [contractor, setContractor] = useState(project?.contractor ?? "");
  const [consultant, setConsultant] = useState(project?.consultant ?? "");
  const [trimFolder, setTrimFolder] = useState(project?.trimFolder ?? "");
  const [budget, setBudget] = useState(project?.budget ?? "");
  const [contingency, setContingency] = useState(project?.contingency ?? "");
  // New projects can start from a template, picked by itself where the asset
  // type matches, or from a copy of another project's plan.
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [startFrom, setStartFrom] = useState(""); // "template:<id>" or "project:<id>"
  const [copyParts, setCopyParts] = useState<CopyPart[]>(["milestones", "tasks", "checklists"]);
  const [templateTouched, setTemplateTouched] = useState(false);
  useEffect(() => {
    if (project) return;
    getTaskTemplates().then(setTemplates).catch(() => setTemplates([]));
    getProjects()
      .then((all) => setProjects([...all].sort((a, b) => a.name.localeCompare(b.name))))
      .catch(() => setProjects([]));
  }, [project]);
  const matchingTemplates = templates.filter(
    (t) => !t.assetType || !assetType || t.assetType.toLowerCase() === assetType.trim().toLowerCase()
  );
  useEffect(() => {
    if (project || templateTouched) return;
    const match = templates.find((t) => t.assetType && assetType && t.assetType.toLowerCase() === assetType.trim().toLowerCase());
    setStartFrom(match ? `template:${match.id}` : "");
  }, [assetType, templates, project, templateTouched]);
  const [latestApprovedBudget, setLatestApprovedBudget] = useState(
    project?.latestApprovedBudget ?? ""
  );
  const [startDate, setStartDate] = useState(
    toDateInputValue(project?.startDate ?? null)
  );
  const [targetCompletionDate, setTargetCompletionDate] = useState(
    toDateInputValue(project?.targetCompletionDate ?? null)
  );
  const [actualCompletionDate, setActualCompletionDate] = useState(
    toDateInputValue(project?.actualCompletionDate ?? null)
  );
  const [defectsLiabilityMonths, setDefectsLiabilityMonths] = useState(
    project?.defectsLiabilityMonths != null ? String(project.defectsLiabilityMonths) : ""
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getUserOptions()
      .then(setUserOptions)
      .catch(() => setError("Failed to load the user list for Project Manager"));
  }, []);

  // A linked manager whose account has since been deactivated isn't in the
  // active-user list, but should still show as the current selection.
  const linkedManagerMissing =
    !!userOptions &&
    !!project?.projectManagerId &&
    projectManagerId === project.projectManagerId &&
    !userOptions.some((u) => u.id === project.projectManagerId);

  const copied = projects.find((p) => startFrom === `project:${p.id}`);

  function start(): ProjectStart | undefined {
    if (project || !startFrom) return undefined;
    return copied ? { copyFrom: { projectId: copied.id, parts: copyParts } } : { templateId: startFrom.replace("template:", "") };
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSave({
        name,
        description: description || null,
        assetType: assetType || null,
        status,
        projectNumber: projectNumber.trim() || null,
        bpRefNo: bpRefNo || null,
        // Leaving an unlinked legacy name (or an unchanged deactivated
        // manager) selected sends nothing, so the server keeps it as is.
        ...(projectManagerId === UNLINKED_MANAGER || linkedManagerMissing
          ? {}
          : { projectManagerId: projectManagerId || null }),
        projectDirector: projectDirector || null,
        projectSponsor: projectSponsor || null,
        location: location || null,
        contractor: contractor || null,
        consultant: consultant.trim() || null,
        trimFolder: trimFolder.trim() || null,
        budget: budget ? String(budget) : null,
        latestApprovedBudget: latestApprovedBudget
          ? String(latestApprovedBudget)
          : null,
        contingency: contingency ? String(contingency) : null,
        startDate: startDate ? new Date(startDate).toISOString() : null,
        targetCompletionDate: targetCompletionDate
          ? new Date(targetCompletionDate).toISOString()
          : null,
        actualCompletionDate: actualCompletionDate
          ? new Date(actualCompletionDate).toISOString()
          : null,
        defectsLiabilityMonths: defectsLiabilityMonths.trim() === "" ? null : Number(defectsLiabilityMonths),
      }, start());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save project");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 bg-navy-800/40 backdrop-blur-[2px] flex justify-end z-50 animate-fade-in">
      <div role="dialog" aria-modal="true" className="bg-white dark:bg-slate-900 shadow-xl w-full max-w-2xl h-full overflow-y-auto animate-slide-in-right border-l border-slate-200 dark:border-slate-800">
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            {project ? "Edit Project" : "New Project"}
          </h2>

          {error && (
            <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-2">
              {error}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Project Name
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
          </div>

          {!project && (
            <div>
              <label htmlFor="start-from" className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Start from
              </label>
              <select
                id="start-from"
                value={startFrom}
                onChange={(e) => {
                  setStartFrom(e.target.value);
                  setTemplateTouched(true);
                }}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              >
                <option value="">A blank project</option>
                {matchingTemplates.length > 0 && (
                  <optgroup label="A template">
                    {matchingTemplates.map((t) => (
                      <option key={t.id} value={`template:${t.id}`}>
                        {t.name}
                        {t.assetType ? ` (${t.assetType})` : ""}
                      </option>
                    ))}
                  </optgroup>
                )}
                {projects.length > 0 && (
                  <optgroup label="A copy of another project">
                    {projects.map((p) => (
                      <option key={p.id} value={`project:${p.id}`}>
                        {p.name}
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              {copied ? (
                <>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 mt-2 text-sm text-slate-700 dark:text-slate-300">
                    {(["milestones", "tasks", "checklists"] as const).map((part) => (
                      <label key={part} className="flex items-center gap-2 capitalize">
                        <input
                          type="checkbox"
                          checked={copyParts.includes(part)}
                          onChange={(e) => setCopyParts((prev) => (e.target.checked ? [...prev, part] : prev.filter((x) => x !== part)))}
                        />
                        {part}
                      </label>
                    ))}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Everything starts as not done.{" "}
                    {!copied.startDate
                      ? "That project has no start date, so dates are left blank."
                      : startDate
                        ? "Dates move to suit this project's start date."
                        : "Enter a start date below to bring the dates across too."}
                  </p>
                </>
              ) : (
                startFrom && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{templateContents(templates.find((t) => startFrom === `template:${t.id}`))}</p>
              )}
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
              Description
            </label>
            <RichTextArea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Asset Type
              </label>
              <input
                value={assetType}
                onChange={(e) => setAssetType(e.target.value)}
                placeholder="e.g. Pipeline, Pump Station"
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Status
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as ProjectStatus)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              >
                {ALL_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABELS[s]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Project Number
              </label>
              <input
                value={projectNumber}
                onChange={(e) => setProjectNumber(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                BP Ref. No.
              </label>
              <input
                value={bpRefNo}
                onChange={(e) => setBpRefNo(e.target.value)}
                placeholder="e.g. 3323"
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                TRIM Folder
              </label>
              <input
                value={trimFolder}
                onChange={(e) => setTrimFolder(e.target.value)}
                placeholder="Container number or link"
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Project Manager
              </label>
              <select
                value={projectManagerId}
                onChange={(e) => setProjectManagerId(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              >
                <option value="">— None —</option>
                {project?.projectManager && !project.projectManagerId && (
                  <option value={UNLINKED_MANAGER}>
                    {project.projectManager} (not a user)
                  </option>
                )}
                {linkedManagerMissing && (
                  <option value={project!.projectManagerId!}>
                    {project!.projectManager} (inactive)
                  </option>
                )}
                {userOptions === null && projectManagerId && projectManagerId !== UNLINKED_MANAGER && (
                  <option value={projectManagerId}>
                    {project?.projectManager ?? user?.name ?? "Loading…"}
                  </option>
                )}
                {userOptions?.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
              {projectManagerId === UNLINKED_MANAGER && (
                <p className="text-xs text-amber-600 dark:text-amber-400 mt-1">
                  Pick a user so they get this project's notifications.
                </p>
              )}
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Project Director
              </label>
              <input
                value={projectDirector}
                onChange={(e) => setProjectDirector(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Project Sponsor
              </label>
              <input
                value={projectSponsor}
                onChange={(e) => setProjectSponsor(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Location
              </label>
              <input
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Contractor
              </label>
              <input
                value={contractor}
                onChange={(e) => setContractor(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Consultant
              </label>
              <input
                value={consultant}
                onChange={(e) => setConsultant(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Original Budget ($, Excl. GST)
              </label>
              <input
                type="number"
                step="0.01"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Latest Approved Budget ($, Excl. GST)
              </label>
              <input
                type="number"
                step="0.01"
                value={latestApprovedBudget}
                onChange={(e) => setLatestApprovedBudget(e.target.value)}
                placeholder="Leave blank if unchanged from original"
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Contingency ($, Excl. GST)
              </label>
              <input
                type="number"
                step="0.01"
                value={contingency}
                onChange={(e) => setContingency(e.target.value)}
                placeholder="Optional — or set on contracts"
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Start Date
              </label>
              <DateInput
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Approved Completion Target
              </label>
              <DateInput
                value={targetCompletionDate}
                onChange={(e) => setTargetCompletionDate(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                Actual Completion
              </label>
              <DateInput
                value={actualCompletionDate}
                onChange={(e) => setActualCompletionDate(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                When the works reached completion. Defects liability starts from here.
              </p>
            </div>
            <div>
              <label
                htmlFor="dlp-months"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Defects Liability (months)
              </label>
              <input
                id="dlp-months"
                type="number"
                min={0}
                max={120}
                step={1}
                inputMode="numeric"
                value={defectsLiabilityMonths}
                onChange={(e) => setDefectsLiabilityMonths(e.target.value)}
                placeholder="12"
                className="w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm"
              />
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Leave blank for the standard 12 months.
              </p>
            </div>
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
              disabled={saving}
              className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Save Project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
