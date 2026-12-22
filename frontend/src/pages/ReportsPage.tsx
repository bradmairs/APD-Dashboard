import { useEffect, useMemo, useState } from "react";
import { getProjects } from "../api";
import { Project } from "../types";
import { ALL_STATUSES, STATUS_LABELS } from "../statusMeta";
import { formatCurrency } from "../format";
import HorizontalBarChart, { BarDatum } from "../charts/HorizontalBarChart";
import StackedProgressChart, { ProgressDatum } from "../charts/StackedProgressChart";
import { SEQUENTIAL_BLUE, chartColor } from "../charts/palette";
import { useTheme } from "../theme/ThemeContext";
import ChartCard from "../components/ChartCard";
import AppLayout from "../components/AppLayout";
import { downloadExcel } from "../excelExport";
import { loadPortfolioData, summarisePortfolio } from "../portfolio";
import { RAG_LABELS } from "../ragMeta";
import MonthlyReportStatusCard from "../components/MonthlyReportStatusCard";

export default function ReportsPage() {
  const { theme } = useTheme();
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getProjects()
      .then(setProjects)
      .catch((err) =>
        setError(err instanceof Error ? err.message : "Failed to load projects")
      )
      .finally(() => setLoading(false));
  }, []);

  const statusData: BarDatum[] = useMemo(
    () =>
      ALL_STATUSES.map((status) => ({
        label: STATUS_LABELS[status],
        value: projects.filter((p) => p.status === status).length,
      })),
    [projects]
  );

  const budgetByAssetType: BarDatum[] = useMemo(() => {
    const totals = new Map<string, number>();
    for (const p of projects) {
      const key = p.assetType || "Unspecified";
      totals.set(key, (totals.get(key) || 0) + (p.budget ? Number(p.budget) : 0));
    }
    return Array.from(totals.entries())
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value);
  }, [projects]);

  const taskProgress: ProgressDatum[] = useMemo(() => {
    return projects
      .filter((p) => p.tasks && p.tasks.length > 0)
      .map((p) => {
        const tasks = p.tasks!;
        return {
          id: p.id,
          label: p.name,
          todo: tasks.filter((t) => t.status === "TODO").length,
          inProgress: tasks.filter((t) => t.status === "IN_PROGRESS").length,
          done: tasks.filter((t) => t.status === "DONE").length,
        };
      })
      .sort((a, b) => {
        const pctA = a.done / (a.todo + a.inProgress + a.done);
        const pctB = b.done / (b.todo + b.inProgress + b.done);
        return pctA - pctB;
      });
  }, [projects]);

  async function run(job: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await job();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't make the file");
    } finally {
      setBusy(false);
    }
  }

  // One page of every open project, for management.
  async function exportPdf() {
    const { downloadPortfolioPdf } = await import("../portfolioPdf");
    await downloadPortfolioPdf(summarisePortfolio(await loadPortfolioData()));
  }

  // The page's charts as tables, after a sheet of the projects themselves.
  async function exportExcel() {
    const data = await loadPortfolioData();
    const { projects: summary } = summarisePortfolio(data);
    const column = (...headers: string[]) => headers.map((header) => ({ header, key: header }));
    await downloadExcel("portfolio-report", [
      {
        title: "Open projects",
        columns: column("Project", "Number", "Stage", "Manager", "Health", "Schedule", "Budget status", "Risk", "Approved budget", "Actual cost", "Forecast cost", "Start date", "Completion"),
        rows: summary.map((p) => ({
          Project: p.project.name,
          Number: p.project.projectNumber,
          Stage: STATUS_LABELS[p.project.status],
          Manager: p.project.projectManager,
          Health: RAG_LABELS[p.health.overall],
          Schedule: RAG_LABELS[p.health.schedule],
          "Budget status": RAG_LABELS[p.health.budget],
          Risk: RAG_LABELS[p.health.risk],
          "Approved budget": p.budget,
          "Actual cost": p.spent,
          "Forecast cost": p.forecast,
          "Start date": p.project.startDate,
          Completion: p.completion,
        })),
      },
      { title: "Projects by status", columns: column("Status", "Projects"), rows: statusData.map((d) => ({ Status: d.label, Projects: d.value })) },
      { title: "Budget by asset type", columns: column("Asset type", "Budget"), rows: budgetByAssetType.map((d) => ({ "Asset type": d.label, Budget: d.value })) },
      {
        title: "Task progress",
        columns: column("Project", "To do", "In progress", "Done", "Complete"),
        rows: taskProgress.map((t) => ({ Project: t.label, "To do": t.todo, "In progress": t.inProgress, Done: t.done, Complete: `${Math.round((t.done / (t.todo + t.inProgress + t.done)) * 100)}%` })),
      },
    ]);
  }

  return (
    <AppLayout
      title="Reports"
      subtitle="Portfolio overview across all projects"
      actions={
        !loading && (
          <>
            <button type="button" onClick={() => void run(exportExcel)} disabled={busy} className="px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-50">
              Export to Excel
            </button>
            <button type="button" onClick={() => void run(exportPdf)} disabled={busy} className="px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50">
              {busy ? "Preparing…" : "Portfolio summary PDF"}
            </button>
          </>
        )
      }
    >
      <div className="space-y-6">
        <MonthlyReportStatusCard />
        {error && (
          <div className="bg-red-50 dark:bg-red-900/30 text-red-700 dark:text-red-400 text-sm rounded p-3">
            {error}
          </div>
        )}

        {loading ? (
          <div className="text-center text-slate-500 dark:text-slate-400 py-12">
            Loading…
          </div>
        ) : (
          <>
            <ChartCard title="Projects by Status">
              <HorizontalBarChart
                data={statusData}
                color={chartColor(SEQUENTIAL_BLUE, theme)}
                formatValue={(v) => String(v)}
              />
            </ChartCard>

            <ChartCard title="Budget by Asset Type">
              <HorizontalBarChart
                data={budgetByAssetType}
                color={chartColor(SEQUENTIAL_BLUE, theme)}
                formatValue={formatCurrency}
                emptyMessage="No budget data yet."
              />
            </ChartCard>

            <ChartCard title="Task Progress by Project">
              <StackedProgressChart data={taskProgress} />
            </ChartCard>
          </>
        )}
      </div>
    </AppLayout>
  );
}
