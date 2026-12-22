import { downloadCsv } from "../csvExport";
import { downloadExcel } from "../excelExport";
import RowMenu from "./RowMenu";

interface Props {
  filename: string;
  columns: { header: string; key: string }[];
  rows: Record<string, unknown>[];
}

const BUTTON =
  "px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap";

// A small "Export" menu dropped next to a panel's "+ New X" button: a
// formatted Excel workbook, or plain CSV.
// Exports whatever rows are currently loaded in the panel (already filtered/
// sorted the same way the panel renders them) — there's no separate backend
// export endpoint since every register's full list is already fetched
// client-side for the panel itself.
export default function ExportCsvButton({ filename, columns, rows }: Props) {
  const title = (filename.charAt(0).toUpperCase() + filename.slice(1)).replace(/-/g, " ");
  // The project's name, when this is on a project's page.
  const project = () => document.querySelector<HTMLElement>("[data-project-name]")?.dataset.projectName ?? "";
  return (
    <RowMenu
      label={`Export ${title.toLowerCase()}`}
      button={{
        text: "Export ▾",
        className: BUTTON,
        title: rows.length === 0 ? "Nothing to export yet" : `Export ${rows.length} row${rows.length === 1 ? "" : "s"}`,
        disabled: rows.length === 0,
      }}
      items={[
        { label: "Excel", icon: "table", onClick: () => void downloadExcel(filename, [{ title, columns, rows }], project()) },
        { label: "CSV", icon: "file", onClick: () => downloadCsv(filename, columns, rows) },
      ]}
    />
  );
}
