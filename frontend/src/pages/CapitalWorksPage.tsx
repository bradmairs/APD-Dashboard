import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { CashFlowEntry, Project } from "../types";
import { getAllCashFlowEntries, getProjects } from "../api";
import { batched } from "../batch";
import { formatCurrency } from "../format";
import { useTheme } from "../theme/ThemeContext";
import { financialYearOf, financialYearMonths, yearOutlook } from "../cashflow";
import { CASH_FLOW_ACTUAL, CASH_FLOW_FORECAST, CHART_GRIDLINE, chartColor } from "../charts/palette";
import AppLayout from "../components/AppLayout";
import ExportCsvButton from "../components/ExportCsvButton";
import { SkeletonTable } from "../components/Skeleton";

const monthName = (month: string, style: Intl.DateTimeFormatOptions) =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-AU", { timeZone: "UTC", ...style });

function compact(v: number): string {
  if (v < 0) return `-${compact(-v)}`;
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${Math.round(v / 1_000)}K`;
  return formatCurrency(v);
}

interface Cell {
  planned: number;
  actual: number;
}

// The capital works program from every project's cash flow: planned (forecast)
// and actual spend by financial year, or by month within one, with totals and
// a chart of the whole program. Excl. GST, as entered.
export default function CapitalWorksPage() {
  const { theme } = useTheme();
  const [projects, setProjects] = useState<Project[]>([]);
  const [entries, setEntries] = useState<CashFlowEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [manager, setManager] = useState("");
  const [hover, setHover] = useState<string | null>(null);
  const [params, setParams] = useSearchParams();
  const monthly = params.get("view") === "month";
  const today = new Date().toLocaleDateString("en-CA").slice(0, 7);
  const currentFy = financialYearOf(today);
  const fy = params.get("fy") ?? currentFy;

  useEffect(() => {
    batched(() => Promise.all([getProjects(), getAllCashFlowEntries()]), { preferCache: true })
      .then(([p, e]) => {
        setProjects(p);
        setEntries(e);
      })
      .finally(() => setLoading(false));
  }, []);

  const managers = Array.from(new Set(projects.map((p) => p.projectManager).filter((m): m is string => !!m))).sort();
  const shown = projects.filter((p) => !manager || p.projectManager === manager);

  const { allYears, periods, grid, totals, outlook } = useMemo(() => {
    const ids = new Set(shown.map((p) => p.id));
    const inScope = entries.filter((e) => ids.has(e.projectId));
    const grid = new Map<string, Map<string, Cell>>();
    const yearSet = new Set<string>();
    for (const e of inScope) {
      const year = financialYearOf(e.month);
      yearSet.add(year);
      if (monthly && year !== fy) continue;
      const period = monthly ? e.month.slice(0, 7) : year;
      const row = grid.get(e.projectId) ?? new Map<string, Cell>();
      const cell = row.get(period) ?? { planned: 0, actual: 0 };
      if (e.type === "ACTUAL") cell.actual += Number(e.amount || 0);
      else cell.planned += Number(e.amount || 0);
      row.set(period, cell);
      grid.set(e.projectId, row);
    }
    yearSet.add(currentFy);
    const allYears = Array.from(yearSet).sort();
    const periods = monthly ? financialYearMonths(fy) : allYears;
    const totals = new Map<string, Cell>();
    for (const period of periods) {
      const t = { planned: 0, actual: 0 };
      for (const row of grid.values()) {
        const c = row.get(period);
        if (c) {
          t.planned += c.planned;
          t.actual += c.actual;
        }
      }
      totals.set(period, t);
    }
    return { allYears, periods, grid, totals, outlook: yearOutlook(inScope, monthly ? fy : currentFy, today) };
  }, [entries, shown, currentFy, monthly, fy, today]);

  const rows = shown
    .filter((p) => grid.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const withEntries = new Set(entries.map((e) => e.projectId));
  const noCashFlow = shown.filter((p) => !withEntries.has(p.id) && p.status !== "COMPLETE" && p.status !== "CANCELLED");

  const max = Math.max(1, ...periods.map((p) => Math.max(totals.get(p)!.planned, totals.get(p)!.actual)));
  const planColor = chartColor(CASH_FLOW_FORECAST, theme);
  const actColor = chartColor(CASH_FLOW_ACTUAL, theme);
  const grid1 = chartColor(CHART_GRIDLINE, theme);

  const csvRows = rows.map((p) => {
    const row: Record<string, unknown> = { project: p.name, manager: p.projectManager ?? "" };
    for (const period of periods) {
      const c = grid.get(p.id)?.get(period);
      row[`${period} planned`] = c ? c.planned.toFixed(2) : "";
      row[`${period} actual`] = c ? c.actual.toFixed(2) : "";
    }
    return row;
  });

  const isNow = (period: string) => period === (monthly ? today : currentFy);
  const heading = (period: string) => (monthly ? monthName(period, { month: "short", year: "2-digit" }) : period);
  // Months across the year add up at the end of the row.
  const rowTotal = (row?: Map<string, Cell>) =>
    [...(row?.values() ?? [])].reduce((t, c) => ({ planned: t.planned + c.planned, actual: t.actual + c.actual }), { planned: 0, actual: 0 });

  function show(next: { view?: string; fy?: string }) {
    const p = new URLSearchParams(params);
    for (const [k, v] of Object.entries(next)) p.set(k, v);
    if (p.get("view") !== "month") {
      p.delete("view");
      p.delete("fy");
    }
    setParams(p, { replace: true });
  }

  return (
    <AppLayout
      title="Capital works and cash flow"
      subtitle="Planned (forecast) and actual spend across all projects, July to June, excl. GST"
      actions={
        <ExportCsvButton
          filename={monthly ? `cash-flow-by-month-${fy}` : "capital-works-by-fy"}
          columns={[
            { header: "Project", key: "project" },
            { header: "Manager", key: "manager" },
            ...periods.flatMap((p) => [
              { header: `${heading(p)} planned`, key: `${p} planned` },
              { header: `${heading(p)} actual`, key: `${p} actual` },
            ]),
          ]}
          rows={csvRows}
        />
      }
    >
      {loading ? (
        <SkeletonTable rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center gap-3">
            <div role="group" aria-label="Show by" className="inline-flex rounded-lg border border-slate-300 dark:border-slate-600 overflow-hidden text-sm">
              {[
                ["year", "By year"],
                ["month", "By month"],
              ].map(([view, label]) => (
                <button
                  key={view}
                  type="button"
                  aria-pressed={monthly === (view === "month")}
                  onClick={() => show({ view })}
                  className={`px-3 py-1.5 ${
                    monthly === (view === "month")
                      ? "bg-blue-600 text-white"
                      : "bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {monthly && (
              <select
                value={fy}
                onChange={(e) => show({ fy: e.target.value })}
                aria-label="Financial year"
                className="text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-2 py-1.5"
              >
                {Array.from(new Set([...allYears, fy])).sort().map((y) => (
                  <option key={y} value={y}>
                    FY {y}
                    {y === currentFy ? " (now)" : ""}
                  </option>
                ))}
              </select>
            )}
            <select
              value={manager}
              onChange={(e) => setManager(e.target.value)}
              aria-label="Project manager"
              className="text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-2 py-1.5"
            >
              <option value="">All project managers</option>
              {managers.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3" aria-label={`Financial year ${monthly ? fy : currentFy}`}>
            {[
              [`Planned FY ${monthly ? fy : currentFy}`, outlook.planned, "Every month's forecast"],
              ["Spent so far", outlook.actual, outlook.planned > 0 ? `${Math.round((outlook.actual / outlook.planned) * 100)}% of the plan` : ""],
              ["Expected by 30 June", outlook.expected, "Spent, plus the forecast for the months to come"],
              ["Expected against plan", outlook.expected - outlook.planned, outlook.expected > outlook.planned ? "Over the plan" : outlook.expected < outlook.planned ? "Under the plan" : "On plan"],
            ].map(([label, value, note], i) => (
              <div key={label} className="card p-4">
                <dt className="text-xs text-slate-600 dark:text-slate-300">{label}</dt>
                <dd className="mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100" title={formatCurrency(value as number)}>
                  {i === 3 && (value as number) > 0 ? "+" : ""}
                  {compact(value as number)}
                </dd>
                <dd className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{note}</dd>
              </div>
            ))}
          </dl>
          {outlook.missing.length > 0 && (
            <p className="text-sm rounded-lg p-3 bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
              {outlook.missing.length === 1 ? "One past month has" : `${outlook.missing.length} past months have`} a forecast but no actual entered (
              {outlook.missing
                .slice(0, 4)
                .map((m) => `${projects.find((p) => p.id === m.projectId)?.name}, ${monthName(m.month, { month: "short", year: "numeric" })}`)
                .join("; ")}
              {outlook.missing.length > 4 ? "; and more" : ""}). The forecast is counted until it is.
            </p>
          )}

          <section className="card p-4" aria-labelledby="cw-chart">
            <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
              <h2 id="cw-chart" className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {monthly ? `Program by month, FY ${fy}` : "Program by financial year"}
              </h2>
              <div className="flex gap-4 text-xs text-slate-600 dark:text-slate-300">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm" style={{ background: planColor }} /> Planned
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-3 h-3 rounded-sm" style={{ background: actColor }} /> Actual
                </span>
              </div>
            </div>
            <div className={`flex items-end h-48 border-b px-2 ${monthly ? "gap-1 sm:gap-4" : "gap-4"}`} style={{ borderColor: grid1 }}>
              {periods.map((period) => {
                const t = totals.get(period)!;
                return (
                  <div
                    key={period}
                    className="relative flex-1 flex items-end justify-center gap-[2px] h-full"
                    onMouseEnter={() => setHover(period)}
                    onMouseLeave={() => setHover(null)}
                  >
                    <div className="w-1/3 max-w-[28px] rounded-t" style={{ height: `${(t.planned / max) * 100}%`, background: planColor }} />
                    <div className="w-1/3 max-w-[28px] rounded-t" style={{ height: `${(t.actual / max) * 100}%`, background: actColor }} />
                    {hover === period && (
                      <div className="absolute bottom-full mb-2 z-10 whitespace-nowrap rounded-lg bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 text-xs px-2.5 py-1.5 shadow-lg pointer-events-none">
                        <div className="font-medium">{monthly ? monthName(period, { month: "long", year: "numeric" }) : `FY ${period}`}</div>
                        <div>Planned {formatCurrency(t.planned)}</div>
                        <div>Actual {formatCurrency(t.actual)}</div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            <div className={`flex px-2 mt-1 ${monthly ? "gap-1 sm:gap-4" : "gap-4"}`}>
              {periods.map((period) => (
                <div
                  key={period}
                  className={`flex-1 min-w-0 text-center text-xs tabular-nums ${
                    isNow(period) ? "font-semibold text-slate-900 dark:text-slate-100" : "text-slate-600 dark:text-slate-300"
                  }`}
                >
                  {monthly ? monthName(period, { month: "short" }) : period}
                  {!monthly && isNow(period) ? " (now)" : ""}
                </div>
              ))}
            </div>
          </section>

          <div className="card overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 dark:bg-slate-900">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-slate-600 dark:text-slate-400 sm:sticky left-0 bg-slate-50 dark:bg-slate-900">Project</th>
                  {periods.map((period) => (
                    <th
                      key={period}
                      className={`px-4 py-3 text-right font-medium whitespace-nowrap ${
                        isNow(period) ? "text-blue-700 dark:text-blue-300" : "text-slate-600 dark:text-slate-400"
                      }`}
                    >
                      {monthly ? heading(period) : `FY ${period}`}
                      <div className="text-[11px] font-normal text-slate-600 dark:text-slate-400">planned / actual</div>
                    </th>
                  ))}
                  {monthly && (
                    <th className="px-4 py-3 text-right font-medium whitespace-nowrap text-slate-600 dark:text-slate-400">
                      FY {fy}
                      <div className="text-[11px] font-normal">planned / actual</div>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {rows.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/60">
                    <td className="px-4 py-2.5 sm:sticky left-0 bg-white dark:bg-slate-800 min-w-[12rem]">
                      <Link to={`/projects/${p.id}?tab=budget`} className="font-medium text-slate-900 dark:text-slate-100 hover:underline">
                        {p.name}
                      </Link>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{p.projectManager || "—"}</div>
                    </td>
                    {periods.map((period) => {
                      const c = grid.get(p.id)?.get(period);
                      return (
                        <td key={period} className={`px-4 py-2.5 text-right whitespace-nowrap ${isNow(period) ? "bg-blue-50/40 dark:bg-blue-500/5" : ""}`}>
                          {c ? (
                            <>
                              <span className="text-slate-600 dark:text-slate-300">{compact(c.planned)}</span>
                              <span className="text-slate-500"> / </span>
                              <span className={c.actual > c.planned && c.planned > 0 ? "text-red-600 dark:text-red-400 font-medium" : "text-slate-900 dark:text-slate-100 font-medium"}>
                                {compact(c.actual)}
                              </span>
                            </>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>
                      );
                    })}
                    {monthly && <TotalCell cell={rowTotal(grid.get(p.id))} />}
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 dark:border-slate-700 font-semibold">
                <tr>
                  <td className="px-4 py-3 text-slate-900 dark:text-slate-100 sm:sticky left-0 bg-white dark:bg-slate-800">Total</td>
                  {periods.map((period) => {
                    const t = totals.get(period)!;
                    return (
                      <td key={period} className="px-4 py-3 text-right whitespace-nowrap text-slate-900 dark:text-slate-100">
                        {compact(t.planned)} / {compact(t.actual)}
                      </td>
                    );
                  })}
                  {monthly && <TotalCell cell={rowTotal(totals)} />}
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            An actual shown in red is above that {monthly ? "month" : "year"}'s plan.
            {noCashFlow.length > 0 && ` No cash flow entered yet: ${noCashFlow.map((p) => p.name).join(", ")}.`}
          </p>
        </div>
      )}
    </AppLayout>
  );
}

function TotalCell({ cell }: { cell: Cell }) {
  return (
    <td className="px-4 py-2.5 text-right whitespace-nowrap font-semibold text-slate-900 dark:text-slate-100">
      {compact(cell.planned)} / {compact(cell.actual)}
    </td>
  );
}
