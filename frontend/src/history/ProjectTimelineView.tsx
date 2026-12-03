import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { TimelineEvent, TimelineLane } from "./historyApi";
import { formatDate } from "../format";

// Every dated thing on the project along one horizontal, scrollable time
// axis, one lane per kind of record. Future/target dates are hollow.

const LANES: { id: TimelineLane; label: string; color: string }[] = [
  { id: "project", label: "Project", color: "#1d4ed8" },
  { id: "milestones", label: "Milestones & tasks", color: "#0f766e" },
  { id: "contracts", label: "Contracts & claims", color: "#7c3aed" },
  { id: "changes", label: "Changes & amendments", color: "#c2410c" },
  { id: "procurement", label: "Procurement", color: "#0e7490" },
  { id: "site", label: "Site & meetings", color: "#15803d" },
  { id: "documents", label: "RFIs, reports & documents", color: "#a16207" },
  { id: "activity", label: "All activity", color: "#64748b" },
];

const ZOOMS = [
  { label: "Years", px: 40 },
  { label: "Months", px: 110 },
  { label: "Weeks", px: 260 },
];

const TAB_LABELS: Record<string, string> = {
  overview: "Overview",
  schedule: "Schedule",
  budget: "Budget & Contract",
  procurement: "Procurement",
  quality: "Quality & Risk",
  site: "Site & Records",
  "monthly-reporting": "Monthly Reporting",
  history: "Timeline & Amendments",
};

const DOT = 11;
const ROW = 15;

function monthIndex(d: Date) {
  return d.getUTCFullYear() * 12 + d.getUTCMonth();
}

function position(date: string, startMonth: number): number {
  const d = new Date(date);
  const days = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  return monthIndex(d) - startMonth + (d.getUTCDate() - 1) / days;
}

export default function ProjectTimelineView({
  projectId,
  events,
}: {
  projectId: string;
  events: TimelineEvent[];
}) {
  const [hidden, setHidden] = useState<Set<TimelineLane>>(new Set(["activity"]));
  const [zoom, setZoom] = useState(1);
  const [view, setView] = useState<"timeline" | "list">("timeline");
  const [selected, setSelected] = useState<TimelineEvent | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const pxPerMonth = ZOOMS[zoom].px;

  const counts = useMemo(() => {
    const c = new Map<TimelineLane, number>();
    for (const e of events) c.set(e.lane, (c.get(e.lane) ?? 0) + 1);
    return c;
  }, [events]);
  const lanes = LANES.filter((l) => counts.get(l.id));
  const visible = useMemo(() => events.filter((e) => !hidden.has(e.lane)), [events, hidden]);

  // The axis covers every event (not just visible ones, so toggling lanes
  // doesn't jump around), plus today, with a month either side.
  const { startMonth, months } = useMemo(() => {
    const now = monthIndex(new Date());
    const all = events.map((e) => monthIndex(new Date(e.date)));
    const min = Math.min(now, ...all) - 1;
    const max = Math.max(now, ...all) + 2;
    return { startMonth: min, months: Math.max(max - min, 12) };
  }, [events]);

  // Stack events that would overlap within a lane onto extra rows.
  const placed = useMemo(() => {
    const byLane = new Map<TimelineLane, { e: TimelineEvent; x: number; row: number }[]>();
    for (const lane of lanes) {
      const rows: number[] = [];
      const items = visible
        .filter((e) => e.lane === lane.id)
        .map((e) => ({ e, x: position(e.date, startMonth) * pxPerMonth }))
        .sort((a, b) => a.x - b.x)
        .map(({ e, x }) => {
          let row = rows.findIndex((last) => x - last >= DOT + 3);
          if (row === -1) {
            row = rows.length;
            rows.push(x);
          } else rows[row] = x;
          return { e, x, row };
        });
      byLane.set(lane.id, items);
    }
    return byLane;
  }, [lanes, visible, startMonth, pxPerMonth]);

  const todayX = position(new Date().toISOString(), startMonth) * pxPerMonth;

  // Open on today.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && view === "timeline") el.scrollLeft = Math.max(0, todayX - el.clientWidth / 2);
    // Only when the zoom or view changes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoom, view, events.length]);

  useEffect(() => setSelected(null), [projectId]);

  const toggle = (lane: TimelineLane) =>
    setHidden((h) => {
      const next = new Set(h);
      if (next.has(lane)) next.delete(lane);
      else next.add(lane);
      return next;
    });

  const color = (lane: TimelineLane) => LANES.find((l) => l.id === lane)?.color ?? "#64748b";

  const monthLabels = Array.from({ length: months }, (_, i) => {
    const m = startMonth + i;
    const year = Math.floor(m / 12);
    const month = m % 12;
    return { i, year, month };
  });

  const listGroups = useMemo(() => {
    const groups = new Map<string, TimelineEvent[]>();
    for (const e of [...visible].sort((a, b) => b.date.localeCompare(a.date))) {
      const key = new Date(e.date).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC" });
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(e);
    }
    return [...groups];
  }, [visible]);

  if (events.length === 0) {
    return <p className="text-sm text-slate-500 dark:text-slate-400">Nothing dated on this project yet.</p>;
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {lanes.map((l) => (
          <button
            key={l.id}
            type="button"
            onClick={() => toggle(l.id)}
            aria-pressed={!hidden.has(l.id)}
            className={`flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
              hidden.has(l.id)
                ? "border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500"
                : "border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200"
            }`}
          >
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: hidden.has(l.id) ? "transparent" : l.color, border: `2px solid ${l.color}` }} />
            {l.label}
            <span className="text-slate-400">{counts.get(l.id)}</span>
          </button>
        ))}
        <div className="ml-auto flex items-center gap-2">
          {view === "timeline" && (
            <>
              <div className="flex rounded border border-slate-300 dark:border-slate-600 overflow-hidden text-xs" role="group" aria-label="Zoom">
                {ZOOMS.map((z, i) => (
                  <button
                    key={z.label}
                    type="button"
                    onClick={() => setZoom(i)}
                    className={`px-2 py-1 ${i === zoom ? "bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900" : "text-slate-600 dark:text-slate-300"}`}
                  >
                    {z.label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  const el = scroller.current;
                  if (el) el.scrollTo({ left: Math.max(0, todayX - el.clientWidth / 2), behavior: "smooth" });
                }}
                className="rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-xs text-slate-600 dark:text-slate-300"
              >
                Today
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setView(view === "timeline" ? "list" : "timeline")}
            className="rounded border border-slate-300 dark:border-slate-600 px-2 py-1 text-xs text-slate-600 dark:text-slate-300"
          >
            {view === "timeline" ? "List view" : "Timeline view"}
          </button>
        </div>
      </div>

      {view === "timeline" ? (
        <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
          <div className="w-36 shrink-0 border-r border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-xs">
            <div className="h-9 border-b border-slate-200 dark:border-slate-700" />
            {lanes.filter((l) => !hidden.has(l.id)).map((l) => {
              const rows = Math.max(1, ...(placed.get(l.id) ?? []).map((p) => p.row + 1));
              return (
                <div
                  key={l.id}
                  className="flex items-center px-2 font-medium text-slate-600 dark:text-slate-300 border-b border-slate-100 dark:border-slate-700/60"
                  style={{ height: rows * ROW + 16 }}
                >
                  {l.label}
                </div>
              );
            })}
          </div>
          <div ref={scroller} className="relative flex-1 overflow-x-auto" tabIndex={0} aria-label="Project timeline, scroll sideways">
            <div className="relative" style={{ width: months * pxPerMonth }}>
              {/* Month axis */}
              <div className="sticky top-0 flex h-9 border-b border-slate-200 dark:border-slate-700 text-[11px] text-slate-500 dark:text-slate-400">
                {monthLabels.map(({ i, year, month }) => (
                  <div
                    key={i}
                    className={`shrink-0 border-l px-1 pt-1 leading-tight ${month === 6 ? "border-slate-400 dark:border-slate-500" : "border-slate-100 dark:border-slate-700/60"}`}
                    style={{ width: pxPerMonth }}
                    title={month === 6 ? `Start of FY ${year}/${String(year + 1).slice(-2)}` : undefined}
                  >
                    {pxPerMonth >= 80 || month === 0 || i === 0 ? (
                      <>
                        <div className={month === 0 ? "font-semibold text-slate-700 dark:text-slate-200" : ""}>
                          {new Date(Date.UTC(year, month, 1)).toLocaleDateString("en-AU", { month: "short", timeZone: "UTC" })}
                        </div>
                        {(month === 0 || i === 0) && <div>{year}</div>}
                      </>
                    ) : null}
                  </div>
                ))}
              </div>
              {/* Today */}
              <div className="pointer-events-none absolute top-0 bottom-0 w-px bg-red-500/70" style={{ left: todayX }}>
                <span className="absolute -top-0 left-1 text-[10px] font-semibold text-red-600 dark:text-red-400">Today</span>
              </div>
              {lanes.filter((l) => !hidden.has(l.id)).map((l) => {
                const items = placed.get(l.id) ?? [];
                const rows = Math.max(1, ...items.map((p) => p.row + 1));
                return (
                  <div
                    key={l.id}
                    className="relative border-b border-slate-100 dark:border-slate-700/60"
                    style={{ height: rows * ROW + 16 }}
                  >
                    {items.map(({ e, x, row }) => (
                      <button
                        key={e.id}
                        type="button"
                        onClick={() => setSelected(e)}
                        title={`${formatDate(e.date)} · ${e.title}`}
                        aria-label={`${formatDate(e.date)}: ${e.title}`}
                        className={`absolute rounded-full transition-transform hover:scale-150 focus:scale-150 focus:outline-none ${
                          selected?.id === e.id ? "ring-2 ring-offset-1 ring-slate-900 dark:ring-white" : ""
                        }`}
                        style={{
                          left: x - DOT / 2,
                          top: 8 + row * ROW,
                          width: DOT,
                          height: DOT,
                          background: e.planned ? "white" : color(e.lane),
                          border: `2px solid ${color(e.lane)}`,
                        }}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-4 max-h-[36rem] overflow-y-auto pr-1">
          {listGroups.map(([month, items]) => (
            <div key={month}>
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">{month}</div>
              <ul className="space-y-1">
                {items.map((e) => (
                  <li key={e.id} className="flex items-start gap-2 text-sm">
                    <span
                      className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: e.planned ? "transparent" : color(e.lane), border: `2px solid ${color(e.lane)}` }}
                    />
                    <span className="w-24 shrink-0 text-slate-500 dark:text-slate-400">{formatDate(e.date)}</span>
                    <button type="button" onClick={() => setSelected(e)} className="text-left text-slate-800 dark:text-slate-200 hover:underline">
                      {e.title}
                      {e.detail && <span className="text-slate-500 dark:text-slate-400"> · {e.detail}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      {selected && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2 text-sm">
          <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: color(selected.lane) }} />
          <span className="font-medium text-slate-900 dark:text-slate-100">{formatDate(selected.date)}</span>
          <span className="text-slate-700 dark:text-slate-300">
            {selected.title}
            {selected.detail && <span className="text-slate-500 dark:text-slate-400"> · {selected.detail}</span>}
            {selected.planned && <span className="ml-1 text-xs text-slate-500">(planned)</span>}
          </span>
          {selected.tab && selected.tab !== "history" && (
            <Link to={`/projects/${projectId}?tab=${selected.tab}`} className="ml-auto text-blue-600 dark:text-blue-400 hover:underline">
              Open in {TAB_LABELS[selected.tab] ?? selected.tab} →
            </Link>
          )}
          <button type="button" onClick={() => setSelected(null)} className="text-xs text-slate-500 hover:underline">
            Close
          </button>
        </div>
      )}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Filled dots have happened; hollow dots are target or due dates. The darker month line marks the start of each
        financial year. Scroll sideways, or use List view.
      </p>
    </div>
  );
}
