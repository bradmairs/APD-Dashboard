import { useEffect, useState } from "react";
import {
  createTaskTemplate,
  deleteTaskTemplate,
  getTaskTemplates,
  updateTaskTemplate,
} from "../api";
import { TaskTemplate, TaskTemplateInput } from "../types";
import { templateContents } from "../templateContents";
import TaskTemplateFormModal from "../components/TaskTemplateFormModal";
import AppLayout from "../components/AppLayout";
import { useConfirm } from "../confirm/ConfirmContext";

export default function TaskTemplatesPage() {
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<TaskTemplate | null>(null);

  async function load() {
    setLoading(true);
    setError(null);
    try {
      setTemplates(await getTaskTemplates());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load templates");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function openCreate() {
    setEditing(null);
    setShowModal(true);
  }

  function openEdit(template: TaskTemplate) {
    setEditing(template);
    setShowModal(true);
  }

  async function handleSave(data: TaskTemplateInput) {
    if (editing) {
      await updateTaskTemplate(editing.id, data);
    } else {
      await createTaskTemplate(data);
    }
    setShowModal(false);
    setEditing(null);
    await load();
  }

  const confirm = useConfirm();

  async function handleDelete(template: TaskTemplate) {
    if (!await confirm(`Delete template "${template.name}"? It stays in the recycle bin for 30 days.`)) return;
    await deleteTaskTemplate(template.id);
    await load();
  }

  return (
    <AppLayout
      title="Task Templates"
      subtitle="Standard tasks, milestones and checklists to start a new project from, or add to one you have"
      actions={
        <>
          <button data-edit
            onClick={openCreate}
            className="px-4 py-2 text-sm rounded bg-blue-600 text-white hover:bg-blue-700"
          >
            + New Template
          </button>
        </>
      }
    >
      <div className="space-y-4">
        {error && (
          <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-3">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-center text-slate-500 dark:text-slate-400 py-12">Loading…</div>
        ) : templates.length === 0 ? (
          <div className="text-center text-slate-500 dark:text-slate-400 py-12 bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700">
            No task templates yet. Create one to reuse a standard set of tasks, milestones and checklists across projects.
          </div>
        ) : (
          <div className="space-y-3">
            {templates.map((template) => (
              <div
                key={template.id}
                className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {template.name}
                    </div>
                    {template.description && (
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                        {template.description}
                      </p>
                    )}
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">
                      {templateContents(template)}
                      {template.items.length > 0 && ` Tasks: ${template.items.map((i) => i.title).join(", ")}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <button
                      onClick={() => openEdit(template)}
                      className="text-xs text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      Edit
                    </button>
                    <button
                      onClick={() => handleDelete(template)}
                      className="text-xs text-red-600 dark:text-red-400 hover:underline"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {showModal && (
        <TaskTemplateFormModal
          template={editing}
          onClose={() => {
            setShowModal(false);
            setEditing(null);
          }}
          onSave={handleSave}
        />
      )}
    </AppLayout>
  );
}
