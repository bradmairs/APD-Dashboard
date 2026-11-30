import { useState } from "react";

// Extra fields from GVW's Project Workbook v7 (3.2), added to existing
// forms as one collapsible group so the form stays short until needed.
export type WorkbookField =
  | { key: string; label: string; kind: "text" | "textarea" | "date" | "money"; placeholder?: string; hint?: string }
  | { key: string; label: string; kind: "select"; options: (string | { value: string; label: string })[]; hint?: string }
  | { key: string; label: string; kind: "checkbox"; hint?: string };

export type WorkbookValues = Record<string, string | boolean>;

export function initialWorkbookValues(record: object | null | undefined, fields: WorkbookField[]): WorkbookValues {
  const out: WorkbookValues = {};
  const r = (record ?? {}) as Record<string, unknown>;
  for (const f of fields) {
    const v = r[f.key];
    if (f.kind === "checkbox") out[f.key] = v === true;
    else if (f.kind === "date") out[f.key] = typeof v === "string" ? v.slice(0, 10) : "";
    else out[f.key] = v === null || v === undefined ? "" : String(v);
  }
  return out;
}

// What to send: blanks as null, numbers as numbers.
export function workbookPayload(values: WorkbookValues, fields: WorkbookField[]): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = values[f.key];
    if (f.kind === "checkbox") out[f.key] = v === true;
    else if (f.key === "interest" || f.key === "influence") out[f.key] = v ? Number(v) : null;
    else if (f.kind === "money") out[f.key] = v === "" ? null : Number(String(v).replace(/[$,\s]/g, ""));
    else out[f.key] = typeof v === "string" && v.trim() ? v.trim() : null;
  }
  return out;
}

export function filledCount(values: WorkbookValues, fields: WorkbookField[]) {
  return fields.filter((f) => (f.kind === "checkbox" ? values[f.key] === true : values[f.key] !== "")).length;
}

const input = "w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm";

export default function WorkbookFields({
  title = "Workbook details",
  intro,
  fields,
  values,
  onChange,
  defaultOpen,
}: {
  title?: string;
  intro?: string;
  fields: WorkbookField[];
  values: WorkbookValues;
  onChange: (values: WorkbookValues) => void;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen ?? filledCount(values, fields) > 0);
  const set = (key: string, v: string | boolean) => onChange({ ...values, [key]: v });
  const done = filledCount(values, fields);
  return (
    <fieldset className="rounded-lg border border-slate-200 dark:border-slate-700">
      <legend className="sr-only">{title}</legend>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-sm font-medium text-slate-800 dark:text-slate-100"
      >
        <span>
          {title}
          <span className="ml-2 text-xs font-normal text-slate-500 dark:text-slate-400">
            {done} of {fields.length} filled · used by the Auditing Checklist
          </span>
        </span>
        <span aria-hidden="true" className={`transition-transform ${open ? "rotate-90" : ""}`}>›</span>
      </button>
      {open && (
        <div className="px-3 pb-3 space-y-3">
          {intro && <p className="text-xs text-slate-500 dark:text-slate-400">{intro}</p>}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {fields.map((f) => {
              const id = `wb-${f.key}`;
              const wide = f.kind === "textarea";
              if (f.kind === "checkbox")
                return (
                  <label key={f.key} className="sm:col-span-2 flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300">
                    <input type="checkbox" checked={values[f.key] === true} onChange={(e) => set(f.key, e.target.checked)} />
                    {f.label}
                    {f.hint && <span className="text-xs text-slate-500 dark:text-slate-400">({f.hint})</span>}
                  </label>
                );
              return (
                <div key={f.key} className={`min-w-0 ${wide ? "sm:col-span-2" : ""}`}>
                  <label htmlFor={id} className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
                    {f.label}
                  </label>
                  {f.kind === "select" ? (
                    <select id={id} value={String(values[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)} className={input}>
                      <option value="">—</option>
                      {f.options.map((o) => {
                        const opt = typeof o === "string" ? { value: o, label: o } : o;
                        return (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        );
                      })}
                    </select>
                  ) : f.kind === "textarea" ? (
                    <textarea id={id} rows={2} value={String(values[f.key] ?? "")} onChange={(e) => set(f.key, e.target.value)} placeholder={f.placeholder} className={input} />
                  ) : (
                    <input
                      id={id}
                      type={f.kind === "date" ? "date" : "text"}
                      inputMode={f.kind === "money" ? "decimal" : undefined}
                      value={String(values[f.key] ?? "")}
                      onChange={(e) => set(f.key, e.target.value)}
                      placeholder={f.placeholder}
                      className={input}
                    />
                  )}
                  {f.hint && <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{f.hint}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </fieldset>
  );
}

// ---- Field lists for each register --------------------------------

export const RISK_WORKBOOK_FIELDS: WorkbookField[] = [
  { key: "impact", label: "Impact (effect on objectives)", kind: "textarea" },
  { key: "existingControls", label: "Existing controls", kind: "textarea" },
  { key: "targetLevel", label: "Target risk level", kind: "select", options: ["Low", "Medium", "High", "Critical"], hint: "If the inherent level is above this, record a treatment." },
  { key: "treatmentStrategy", label: "Treatment strategy", kind: "select", options: ["Avoid", "Mitigate", "Share", "Retention", "Exploit", "Enhance"] },
  { key: "treatmentOwner", label: "Treatment owner(s)", kind: "text" },
  { key: "reviewFrequency", label: "Review frequency", kind: "select", options: ["Weekly", "Fortnightly", "Monthly", "Quarterly"] },
  { key: "lastReviewedAt", label: "Last reviewed", kind: "date" },
  { key: "movement", label: "Movement since last review", kind: "select", options: ["New", "No Movement", "Increased", "Decreased"] },
  {
    key: "reportingRequired", label: "Reporting required", kind: "select",
    options: ["Project Sponsor and Portfolio Steering Committee", "Project Sponsor and Portfolio Steering Committee (by exception)", "Project Sponsor", "Register maintenance only", "Other (specify in comments)"],
  },
];

const ENGAGEMENT = ["Unaware", "Resistant", "Neutral", "Supportive", "Leading"];
export const STAKEHOLDER_WORKBOOK_FIELDS: WorkbookField[] = [
  { key: "interest", label: "Interest (1–5)", kind: "select", options: ["1", "2", "3", "4", "5"] },
  { key: "influence", label: "Influence (1–5)", kind: "select", options: ["1", "2", "3", "4", "5"] },
  { key: "currentEngagement", label: "Current engagement", kind: "select", options: ENGAGEMENT },
  { key: "desiredEngagement", label: "Desired engagement", kind: "select", options: ENGAGEMENT },
  { key: "engagementActions", label: "Engagement actions", kind: "textarea", placeholder: "e.g. Fortnightly briefing ahead of construction" },
  { key: "engagementOwner", label: "Engagement owner", kind: "text" },
];

// The workbook's interest/influence quadrant.
export function stakeholderQuadrant(interest: number | null | undefined, influence: number | null | undefined): string | null {
  if (!interest || !influence) return null;
  if (interest >= 3 && influence >= 3) return "Manage closely";
  if (interest >= 3) return "Keep informed";
  if (influence >= 3) return "Keep satisfied";
  return "Monitor";
}

export const CONTRACT_WORKBOOK_FIELDS: WorkbookField[] = [
  { key: "approvedBudget", label: "Approved contract budget (ex. GST)", kind: "money", hint: "Contract sum plus provisional items and contingency, as approved." },
  { key: "budgetApprovalRef", label: "Budget approval TRIM reference", kind: "text", placeholder: "DOCXX/XXXXX" },
];

export function variationWorkbookFields(contracts: { id: string; partyName: string; contractNumber: string | null }[]): WorkbookField[] {
  return [
    {
      key: "contractId", label: "Contract", kind: "select",
      options: contracts.map((c) => ({ value: c.id, label: [c.contractNumber, c.partyName].filter(Boolean).join(" · ") })),
    },
    { key: "fundedFrom", label: "Funded from (contract budget item)", kind: "text", placeholder: "e.g. B1 provisional item, C1 contingency" },
    { key: "approvalReference", label: "GVW delegate approval reference", kind: "text", placeholder: "DOCXX/XXXXX", hint: "Needed once the variation is approved." },
  ];
}

export const LESSON_WORKBOOK_FIELDS: WorkbookField[] = [
  { key: "ownerName", label: "Assigned owner", kind: "text" },
  { key: "dueDate", label: "Due date", kind: "date" },
  { key: "periscopeRef", label: "Periscope reference", kind: "text" },
  { key: "pscReviewed", label: "Recommendation reviewed by the Portfolio Steering Committee", kind: "checkbox" },
];
