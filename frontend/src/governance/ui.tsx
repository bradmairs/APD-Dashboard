import { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Option } from "./types";

// Small shared pieces for the gateway and audit screens.

export function projectLink(projectId: string, tab: string, section?: string) {
  const q = new URLSearchParams();
  if (tab && tab !== "overview") q.set("tab", tab);
  if (section) q.set("section", section);
  const qs = q.toString();
  return `/projects/${projectId}${qs ? `?${qs}` : ""}`;
}

export function Card({ id, title, subtitle, actions, children }: { id?: string; title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section id={id} className="card p-4 sm:p-5 scroll-mt-28">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{title}</h2>
          {subtitle && <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

// A row of buttons that act as one choice (Low / Moderate / High).
export function Segmented({
  value, options, onChange, disabled, label, tones,
}: {
  value: string | undefined;
  options: Option[];
  onChange: (v: string) => void;
  disabled?: boolean;
  label: string;
  tones?: Record<string, string>;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
      {options.map((o) => {
        const on = value === o.value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            disabled={disabled}
            onClick={() => onChange(on ? "" : o.value)}
            className={`px-2.5 py-1 text-xs font-medium border-r last:border-r-0 border-slate-200 dark:border-slate-700 transition-colors disabled:cursor-not-allowed ${
              on
                ? tones?.[o.value] ?? "bg-navy-700 text-white dark:bg-blue-600"
                : "bg-white text-slate-600 hover:bg-slate-50 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

// Selected-button colours with readable text (WCAG AA).
export const RATING_TONES: Record<string, string> = {
  LOW: "bg-emerald-700 text-white",
  MODERATE: "bg-amber-300 text-slate-900",
  HIGH: "bg-red-700 text-white",
};
export const CONFIDENCE_TONES: Record<string, string> = {
  HIGH: "bg-emerald-700 text-white",
  MEDIUM: "bg-amber-300 text-slate-900",
  LOW: "bg-red-700 text-white",
};
export const ANSWER_TONES: Record<string, string> = {
  YES: "bg-emerald-700 text-white",
  YES_WITH_CONDITIONS: "bg-amber-300 text-slate-900",
  NO: "bg-red-700 text-white",
};

export function Field({ label, children, wide, hint }: { label: string; children: ReactNode; wide?: boolean; hint?: ReactNode }) {
  return (
    <label className={`block min-w-0 ${wide ? "sm:col-span-2 lg:col-span-3" : ""}`}>
      <span className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-slate-500 dark:text-slate-400 mt-1">{hint}</span>}
    </label>
  );
}

export const inputCls =
  "w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-700 dark:text-slate-100 px-2.5 py-1.5 text-sm disabled:bg-slate-50 dark:disabled:bg-slate-800";

export function Select({ value, options, onChange, disabled, blank = "—", ariaLabel }: { value: string | null | undefined; options: Option[]; onChange: (v: string) => void; disabled?: boolean; blank?: string; ariaLabel?: string }) {
  return (
    <select aria-label={ariaLabel} value={value ?? ""} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={inputCls}>
      <option value="">{blank}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export function CategoryBadge({ category, pathway }: { category: string | null; pathway?: string }) {
  if (pathway === "DTF") return <Pill tone="blue">DTF-referred</Pill>;
  if (pathway === "EMERGENT") return <Pill tone="slate">Emergent works</Pill>;
  if (!category) return <Pill tone="slate">Not sized</Pill>;
  const tone = category === "MAJOR" ? "red" : category === "MODERATE" ? "amber" : "green";
  return <Pill tone={tone}>{category[0] + category.slice(1).toLowerCase()}</Pill>;
}

export function Pill({ tone, children, title, wrap }: { tone: "green" | "amber" | "red" | "slate" | "blue"; children: ReactNode; title?: string; wrap?: boolean }) {
  const cls = {
    green: "bg-emerald-50 text-emerald-800 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30",
    amber: "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30",
    red: "bg-red-50 text-red-800 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30",
    slate: "bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-700/50 dark:text-slate-300 dark:ring-slate-600",
    blue: "bg-blue-50 text-blue-800 ring-blue-200 dark:bg-blue-600/10 dark:text-blue-300 dark:ring-blue-500/30",
  }[tone];
  return (
    <span title={title} className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${wrap ? "" : "whitespace-nowrap"} ${cls}`}>
      {children}
    </span>
  );
}

export const GATEWAY_STATE_LABEL: Record<string, string> = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  RECOMMENDED: "With PSC",
  ENDORSED: "Endorsed",
  NOT_ENDORSED: "Not endorsed",
};
// Short marks for tight spaces (the full label goes in a title and for
// screen readers).
export const GATEWAY_STATE_SYMBOL: Record<string, string> = {
  NOT_STARTED: "–",
  IN_PROGRESS: "…",
  RECOMMENDED: "PSC",
  ENDORSED: "✓",
  NOT_ENDORSED: "✕",
};
export const GATEWAY_STATE_TONE: Record<string, "green" | "amber" | "red" | "slate" | "blue"> = {
  NOT_STARTED: "slate",
  IN_PROGRESS: "amber",
  RECOMMENDED: "blue",
  ENDORSED: "green",
  NOT_ENDORSED: "red",
};

// A meter: done of total, with the numbers beside it.
export function Meter({ done, total, label }: { done: number; total: number; label: string }) {
  const pct = total ? Math.round((done / total) * 100) : 100;
  const tone = pct === 100 ? "bg-emerald-500" : pct >= 60 ? "bg-blue-500" : pct >= 30 ? "bg-amber-500" : "bg-red-500";
  return (
    <div className="min-w-[8rem]" title={`${label}: ${done} of ${total}`}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-slate-500 dark:text-slate-400">{label}</span>
        <span className="font-medium tabular-nums text-slate-700 dark:text-slate-200">
          {done}/{total}
        </span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden" role="meter" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done} aria-label={label}>
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function ToLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="text-blue-700 dark:text-blue-300 hover:underline">
      {children}
    </Link>
  );
}
