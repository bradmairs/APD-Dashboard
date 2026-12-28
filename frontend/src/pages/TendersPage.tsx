import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { PipelineTender, TenderStatus } from "../types";
import { getTenderPipeline } from "../api";
import { formatCurrency, formatDate } from "../format";
import { financialYearOf } from "../cashflow";
import { TENDER_METHOD_LABELS, TENDER_STATUS_COLORS, TENDER_STATUS_LABELS } from "../tenderMeta";
import { PROMPT_COLORS, PROMPT_ICONS, submissionCount, tenderPrompts, todayIso, validityExpiry } from "../tender/evaluation";
import AppLayout from "../components/AppLayout";
import EmptyState from "../components/EmptyState";
import ExportCsvButton from "../components/ExportCsvButton";
import { SkeletonTable } from "../components/Skeleton";
import { Icon } from "../components/icons";

const SHOW: [string, string, TenderStatus[]][] = [
  ["active", "Under way", ["PLANNED", "ISSUED", "EVALUATION"]],
  ["planned", "Planned", ["PLANNED"]],
  ["issued", "Out to tender", ["ISSUED"]],
  ["evaluation", "Being evaluated", ["EVALUATION"]],
  ["awarded", "Awarded", ["AWARDED"]],
  ["all", "All", ["PLANNED", "ISSUED", "EVALUATION", "AWARDED", "CANCELLED"]],
];
const SELECT = "text-sm rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-2 py-1.5";
const TONES = ["late", "soon", "todo", "info"];
const COMING_UP_DAYS = 60;

const total = (values: (string | number | null)[]) => values.reduce<number>((sum, v) => sum + (Number(v) || 0), 0);
const hrefFor = (t: PipelineTender) => `/projects/${t.project.id}?tab=procurement&section=tender-packages`;

// Every project's tenders in one place: where each is up to, what it needs
// next and the dates coming up.
export default function TendersPage() {
  const [tenders, setTenders] = useState<PipelineTender[] | null>(null);
  const [locked, setLocked] = useState(0);
  const [months, setMonths] = useState<number>();
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [params, setParams] = useSearchParams();
  const show = SHOW.find(([id]) => id === params.get("show")) ?? SHOW[0];
  const manager = params.get("manager") ?? "";
  const today = todayIso();

  useEffect(() => {
    getTenderPipeline()
      .then((p) => {
        setTenders(p.packages);
        setLocked(p.lockedProjects);
        setMonths(p.marketToAwardMonths);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load the tenders"));
  }, []);

  function setParam(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  }

  const managers = [...new Set((tenders ?? []).map((t) => t.project.projectManager).filter((m): m is string => !!m))].sort();
  const mine = useMemo(() => (tenders ?? []).filter((t) => !manager || t.project.projectManager === manager), [tenders, manager]);
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mine
      .filter((t) => show[2].includes(t.status))
      .filter((t) => !q || [t.packageNumber, t.title, t.project.name, t.awardedTo, ...t.submissions.map((s) => s.tendererName)].join(" ").toLowerCase().includes(q))
      .map((t) => ({ t, prompts: tenderPrompts(t, t.submissions, t.log, t.project.contracts, today, { approval: t.approval, panelToScore: t.panelToScore, marketToAwardMonths: months }) }))
      .sort((a, b) => {
        const tone = (r: typeof a) => (r.prompts.length ? TONES.indexOf(r.prompts[0].tone) : TONES.length);
        // Finished ones last, newest award first.
        return tone(a) - tone(b) || (b.t.dateAwarded ?? "").localeCompare(a.t.dateAwarded ?? "") || (a.t.closingDate ?? "9").localeCompare(b.t.closingDate ?? "9");
      });
  }, [mine, search, show, today, months]);

  const until = new Date(Date.parse(today) + COMING_UP_DAYS * 86_400_000).toISOString().slice(0, 10);
  const comingUp = mine
    .flatMap((t) => {
      const dates: [string, string | null][] =
        t.status === "PLANNED" || t.status === "ISSUED"
          ? [["Site briefing", t.siteBriefingDate], ["Closes", t.closingDate], ["Target award", t.targetAwardDate]]
          : t.status === "EVALUATION"
            ? [["Prices valid until", validityExpiry(t)], ["Target award", t.targetAwardDate]]
            : [];
      return dates.flatMap(([what, date]) => (date && date.slice(0, 10) >= today && date.slice(0, 10) <= until ? [{ t, what, date }] : []));
    })
    .sort((a, b) => a.date.localeCompare(b.date));

  const inStatus = (s: TenderStatus) => mine.filter((t) => t.status === s);
  const fy = financialYearOf(today);
  const awarded = inStatus("AWARDED").filter((t) => t.dateAwarded && financialYearOf(t.dateAwarded.slice(0, 7)) === fy);
  // Against the estimate, for those with both figures.
  const compared = awarded.filter((t) => Number(t.awardedValue) && Number(t.estimatedValue));
  const saved = total(compared.map((t) => t.estimatedValue)) - total(compared.map((t) => t.awardedValue));
  const estimate = (list: PipelineTender[]) => {
    const sum = total(list.map((t) => t.estimatedValue));
    return sum ? `${formatCurrency(sum)} estimated` : "";
  };
  const tiles: [string, string, number, string][] = [
    ["planned", "Planned", inStatus("PLANNED").length, estimate(inStatus("PLANNED"))],
    ["issued", "Out to tender", inStatus("ISSUED").length, estimate(inStatus("ISSUED"))],
    ["evaluation", "Being evaluated", inStatus("EVALUATION").length, estimate(inStatus("EVALUATION"))],
    [
      "awarded",
      `Awarded FY ${fy}`,
      awarded.length,
      awarded.length
        ? `${formatCurrency(total(awarded.map((t) => t.awardedValue)))}${compared.length && saved ? `, ${formatCurrency(Math.abs(saved))} ${saved > 0 ? "under" : "over"} estimate` : ""}`
        : "",
    ],
  ];

  return (
    <AppLayout
      title="Tenders"
      subtitle="Every project's tenders: where each is up to and what it needs next. Values excl. GST"
      actions={
        <ExportCsvButton
          filename="tenders"
          columns={[
            { header: "Project", key: "project" },
            { header: "Project manager", key: "manager" },
            { header: "Number", key: "number" },
            { header: "Tender", key: "title" },
            { header: "Status", key: "status" },
            { header: "Method", key: "method" },
            { header: "Estimate", key: "estimate" },
            { header: "Issued", key: "issued" },
            { header: "Closes", key: "closes" },
            { header: "Submissions", key: "submissions" },
            { header: "Prices valid until", key: "valid" },
            { header: "Target award", key: "target" },
            { header: "Awarded to", key: "awardedTo" },
            { header: "Awarded value", key: "awardedValue" },
            { header: "Awarded", key: "awarded" },
            { header: "Next", key: "next" },
          ]}
          rows={rows.map(({ t, prompts }) => ({
            project: t.project.name,
            manager: t.project.projectManager ?? "",
            number: t.packageNumber ?? "",
            title: t.title,
            status: TENDER_STATUS_LABELS[t.status],
            method: TENDER_METHOD_LABELS[t.method],
            estimate: t.estimatedValue === null ? null : Number(t.estimatedValue),
            issued: t.dateIssued?.slice(0, 10) ?? null,
            closes: t.closingDate?.slice(0, 10) ?? null,
            submissions: submissionCount(t, t.submissions),
            valid: validityExpiry(t),
            target: t.targetAwardDate?.slice(0, 10) ?? null,
            awardedTo: t.awardedTo ?? "",
            awardedValue: t.awardedValue === null ? null : Number(t.awardedValue),
            awarded: t.dateAwarded?.slice(0, 10) ?? null,
            next: prompts.map((p) => p.text).join("; "),
          }))}
        />
      }
    >
      {error ? (
        <p className="text-sm text-red-700 dark:text-red-400">{error}</p>
      ) : !tenders ? (
        <SkeletonTable rows={6} />
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {tiles.map(([id, label, count, note]) => (
              <button
                key={id}
                type="button"
                aria-pressed={show[0] === id}
                onClick={() => setParam("show", show[0] === id ? "" : id)}
                className={`card p-4 text-left hover:border-blue-400 dark:hover:border-blue-500 ${show[0] === id ? "!border-blue-600 dark:!border-blue-400" : ""}`}
              >
                <span className="block text-xs text-slate-600 dark:text-slate-300">{label}</span>
                <span className="block mt-1 text-xl font-semibold text-slate-900 dark:text-slate-100">{count}</span>
                <span className="block text-xs text-slate-600 dark:text-slate-300 mt-0.5 min-h-[1rem]">{note}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select aria-label="Show" value={show[0]} onChange={(e) => setParam("show", e.target.value === "active" ? "" : e.target.value)} className={SELECT}>
              {SHOW.map(([id, label]) => (
                <option key={id} value={id}>
                  {label}
                </option>
              ))}
            </select>
            <select aria-label="Project manager" value={manager} onChange={(e) => setParam("manager", e.target.value)} className={SELECT}>
              <option value="">All project managers</option>
              {managers.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
            <input
              type="search"
              aria-label="Search tenders"
              placeholder="Tender, project or tenderer"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`${SELECT} w-64 max-w-full`}
            />
            {locked > 0 && (
              <span className="text-xs text-slate-600 dark:text-slate-300">
                {locked === 1 ? "One project's tenders aren't" : `${locked} projects' tenders aren't`} shown: the Procurement section is locked. Unlock it on the project's Procurement tab.
              </span>
            )}
          </div>

          <div className="grid gap-6 xl:grid-cols-[1fr_20rem] items-start">
            {rows.length === 0 ? (
              <EmptyState icon="layers" text={tenders.length ? "No tenders match." : "No tenders yet. Add one on a project's Procurement tab."} />
            ) : (
              <ul className="card divide-y divide-slate-100 dark:divide-slate-800 min-w-0">
                {rows.map(({ t, prompts }) => {
                  const received = submissionCount(t, t.submissions);
                  const facts = [
                    TENDER_METHOD_LABELS[t.method],
                    t.status === "AWARDED"
                      ? [t.awardedTo && `Awarded to ${t.awardedTo}`, t.awardedValue !== null && formatCurrency(t.awardedValue), t.dateAwarded && formatDate(t.dateAwarded)].filter(Boolean).join(", ")
                      : t.estimatedValue !== null && `Est. ${formatCurrency(t.estimatedValue)}`,
                    t.status !== "AWARDED" && t.closingDate && `${t.closingDate.slice(0, 10) < today ? "Closed" : "Closes"} ${formatDate(t.closingDate)}`,
                    received > 0 && `${received} submission${received === 1 ? "" : "s"}`,
                  ].filter(Boolean);
                  return (
                    <li key={t.id} className="p-4">
                      <div className="flex items-center gap-2 flex-wrap">
                        {t.packageNumber && <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{t.packageNumber}</span>}
                        <Link to={hrefFor(t)} className="text-sm font-medium text-slate-900 dark:text-slate-100 hover:underline">
                          {t.title}
                        </Link>
                        <span className={`text-xs px-2 py-0.5 rounded-full ${TENDER_STATUS_COLORS[t.status]}`}>{TENDER_STATUS_LABELS[t.status]}</span>
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-300 mt-1">
                        {t.project.name}
                        {t.project.projectManager && ` · ${t.project.projectManager}`}
                      </div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{facts.join(" · ")}</div>
                      {prompts.length > 0 && (
                        <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-0.5">
                          {prompts.map((p) => (
                            <li key={p.text} className={`flex items-center gap-1.5 text-xs font-medium ${PROMPT_COLORS[p.tone]}`}>
                              <Icon name={PROMPT_ICONS[p.tone]} className="w-3.5 h-3.5 shrink-0" />
                              {p.text}
                            </li>
                          ))}
                        </ul>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
            <section className="card p-4" aria-labelledby="tenders-coming-up">
              <h2 id="tenders-coming-up" className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Next {COMING_UP_DAYS} days
              </h2>
              {comingUp.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">No tender dates coming up.</p>
              ) : (
                <ul className="space-y-3">
                  {comingUp.map(({ t, what, date }) => (
                    <li key={`${t.id}-${what}`} className="text-sm">
                      <div className="text-slate-900 dark:text-slate-100">
                        <span className="font-medium">{formatDate(date)}</span> · {what}
                      </div>
                      <Link to={hrefFor(t)} className="text-xs text-blue-700 dark:text-blue-300 hover:underline">
                        {t.title}
                      </Link>
                      <div className="text-xs text-slate-500 dark:text-slate-400">{t.project.name}</div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
