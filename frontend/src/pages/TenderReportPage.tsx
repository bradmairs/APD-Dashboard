import { ReactNode, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ApprovalRequest, Project, TenderPanelScores, TenderLogEntry, TenderPackage, TenderSubmission } from "../types";
import { getApprovals, getPanelScores, getProject, getTenderLog, getTenderPackages, getTenderSubmissions } from "../api";
import { batched } from "../batch";
import { formatCurrency, formatDate } from "../format";
import { TENDER_METHOD_LABELS, TENDER_STATUS_LABELS } from "../tenderMeta";
import { awardApproval, awardState, difference, evaluate, panelOf, submissionCount, validityExpiry } from "../tender/evaluation";
import { CONFLICT_LABELS } from "../tender/dialogs";
import { packageRequirementStatus } from "../procurementPackageItems";
import FormattedText from "../components/FormattedText";
import gvwLogo from "../assets/gvw-logo.webp";

const TH = "py-1.5 px-2 font-medium";
const TD = "py-1.5 px-2 align-top";

// The tender evaluation report for one package, filled in from what's on the
// Procurement tab, to print or save as a PDF for approval.
export default function TenderReportPage() {
  const { id, packageId } = useParams<{ id: string; packageId: string }>();
  const [data, setData] = useState<{ project: Project; pkg?: TenderPackage; submissions: TenderSubmission[]; log: TenderLogEntry[]; approval: ApprovalRequest | null; panel?: TenderPanelScores } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  // A paper page: always shown in light mode, whatever the app theme.
  useEffect(() => {
    const root = document.documentElement;
    const wasDark = root.classList.contains("dark");
    root.classList.remove("dark");
    return () => {
      if (wasDark) root.classList.add("dark");
    };
  }, []);

  useEffect(() => {
    if (!id) return;
    batched(() => Promise.all([getProject(id), getTenderPackages(id), getTenderSubmissions(id), getTenderLog(id), getApprovals({ projectId: id }), getPanelScores(id)]))
      .then(([project, packages, submissions, log, approvals, panelScores]) =>
        setData({
          project,
          pkg: packages.find((p) => p.id === packageId),
          submissions: submissions.filter((s) => s.tenderPackageId === packageId),
          log: log.filter((l) => l.tenderPackageId === packageId),
          approval: awardApproval(approvals, packageId ?? ""),
          panel: panelScores.find((p) => p.tenderPackageId === packageId),
        })
      )
      .catch((err) => setError(err instanceof Error ? err.message : "Couldn't load the tender"));
  }, [id, packageId]);

  if (error) return <div className="p-6 text-red-600">{error}</div>;
  if (!data) return <div className="p-6 text-slate-500">Loading…</div>;
  const back = `/projects/${data.project.id}?tab=procurement&section=tender-submissions`;
  const { project, pkg, submissions, log, approval } = data;
  if (!pkg) {
    return (
      <div className="p-6 text-sm text-slate-700">
        This tender isn't available. It may have been deleted, or the project's Procurement section is locked.{" "}
        <Link to={back} className="text-blue-700 hover:underline">
          Open the Procurement tab
        </Link>
      </div>
    );
  }

  const all = evaluate(pkg, submissions);
  const rows = all.filter((r) => r.submission.stage === "SUBMITTED");
  const others = all.filter((r) => r.submission.stage !== "SUBMITTED");
  const recommended = rows.filter((r) => r.submission.recommended);
  // Shown when it covers what's recommended here, or what was awarded.
  const winner = pkg.status === "AWARDED" ? rows.find((r) => r.submission.tendererName === pkg.awardedTo) : recommended.length === 1 ? recommended[0] : undefined;
  const price = pkg.status === "AWARDED" ? pkg.awardedValue : winner?.submission.tenderPrice ?? null;
  const approved = awardState(approval, winner?.submission.id ?? null, price === null ? null : Number(price)) === "approved";
  const scorers = panelOf(pkg.panel).filter((m) => m.scoring);
  const scoredFirst = data.panel && data.panel.toScore.length === 0 && scorers.length > 0 && !data.panel.hidden && data.panel.scores.length > 0;
  const { band, required } = packageRequirementStatus(pkg, []);
  const addenda = log.filter((l) => l.kind === "ADDENDUM");
  const queries = log.filter((l) => l.kind === "QUERY");
  const notes = rows.filter((r) => r.submission.notes);
  const received = submissionCount(pkg, submissions);
  const name = `${pkg.packageNumber ? `${pkg.packageNumber} ` : ""}${pkg.title}`;

  async function download() {
    setExporting(true);
    setError(null);
    try {
      const { downloadElementAsPdf } = await import("../pdfExport");
      await downloadElementAsPdf("tender-report", `${name} - Tender Evaluation`);
    } finally {
      setExporting(false);
    }
  }

  const facts: [string, string][] = [
    ["Method", TENDER_METHOD_LABELS[pkg.method]],
    ["Status", TENDER_STATUS_LABELS[pkg.status]],
    ["Estimate", formatCurrency(pkg.estimatedValue)],
    ["Submissions", String(received)],
    ["Issued", formatDate(pkg.dateIssued)],
    ["Site briefing", formatDate(pkg.siteBriefingDate)],
    ["Closed", formatDate(pkg.closingDate)],
    ["Prices valid until", formatDate(validityExpiry(pkg))],
  ];

  return (
    <div className="min-h-screen bg-slate-100 print:bg-white">
      <div className="max-w-5xl mx-auto px-4 py-6 print:p-0 print:max-w-none">
        <div className="flex items-center justify-between gap-3 flex-wrap mb-4 print:hidden">
          <Link to={back} className="text-sm text-blue-700 hover:underline">
            ← Back to {project.name}
          </Link>
          <div className="flex gap-2">
            <button onClick={download} disabled={exporting} className="px-4 py-2 text-sm rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 disabled:opacity-50">
              {exporting ? "Generating…" : "Download PDF"}
            </button>
            <button onClick={() => window.print()} className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700">
              Print
            </button>
          </div>
        </div>

        <div id="tender-report" className="bg-white text-slate-900 rounded-xl shadow-sm p-5 sm:p-8 print:shadow-none print:rounded-none print:p-4 space-y-6">
          <header className="flex items-start justify-between gap-6 border-b border-slate-200 pb-4">
            <div>
              <div className="text-xs text-slate-500">Tender evaluation report · {formatDate(new Date().toISOString())} · Commercial in confidence</div>
              <h1 className="text-2xl font-semibold tracking-tight mt-0.5">{name}</h1>
              <div className="text-sm text-slate-600 mt-1">{[project.name, project.projectNumber].filter(Boolean).join(" · ")}</div>
            </div>
            <img src={gvwLogo} alt="Goulburn Valley Water" className="h-14 w-auto" />
          </header>

          <Section title={pkg.status === "AWARDED" ? "Outcome" : "Recommendation"}>
            {pkg.status === "AWARDED" ? (
              <p className="text-base font-medium">
                Awarded to {pkg.awardedTo ?? "—"}
                {pkg.awardedValue !== null && ` for ${formatCurrency(pkg.awardedValue)} excl. GST`}
                {pkg.dateAwarded && ` on ${formatDate(pkg.dateAwarded)}`}
              </p>
            ) : recommended.length ? (
              recommended.map((r) => (
                <p key={r.submission.id} className="text-base font-medium">
                  Award to {r.submission.tendererName}
                  {r.submission.tenderPrice && ` for ${formatCurrency(r.submission.tenderPrice)} excl. GST`}
                </p>
              ))
            ) : (
              <p className="text-sm text-slate-600">No tenderer has been recommended yet.</p>
            )}
            {pkg.recommendationReason && <FormattedText className="text-sm text-slate-700 mt-1" text={pkg.recommendationReason} />}
          </Section>

          <Section title="The tender">
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-x-5 gap-y-3 text-sm">
              {facts.map(([label, value]) => (
                <div key={label}>
                  <dt className="text-xs text-slate-500">{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {pkg.description && <FormattedText className="text-sm text-slate-700 mt-3" text={pkg.description} />}
            {band && (
              <p className="text-sm text-slate-700 mt-3">
                <span className="text-slate-500">Procurement requirements for {band.label}: </span>
                {required.join(", ")}
              </p>
            )}
          </Section>

          <Section title="Tenders received">
            {rows.length === 0 ? (
              <p className="text-sm text-slate-600">None recorded.</p>
            ) : (
              <Table
                head={["Rank", "Tenderer", "Received", "Price (excl. GST)", "Against estimate", "Against lowest", "Conforming", "Score"]}
                right={[3, 4, 5, 7]}
                rows={rows.map((r) => [
                  r.rank ?? "—",
                  <span className={r.submission.recommended ? "font-semibold" : ""}>
                    {r.submission.tendererName}
                    {r.submission.recommended && " (recommended)"}
                  </span>,
                  formatDate(r.submission.dateReceived),
                  r.submission.tenderPrice ? formatCurrency(r.submission.tenderPrice) : "—",
                  difference(r.vsEstimate, "On estimate") || "—",
                  difference(r.vsLowest, "Lowest") || "—",
                  r.submission.conforming === null ? "Not checked" : r.submission.conforming ? "Yes" : "No",
                  r.total ?? "—",
                ])}
              />
            )}
            {others.length > 0 && (
              <p className="text-sm text-slate-600 mt-2">
                Invited, no tender received: {others.map((r) => `${r.submission.tendererName}${r.submission.stage === "DECLINED" ? " (declined)" : ""}`).join(", ")}.
              </p>
            )}
          </Section>

          {pkg.criteria.length > 0 && rows.length > 0 && (
            <Section title="Scores against the criteria">
              <Table
                head={["Criterion", "Weighting", ...rows.map((r) => r.submission.tendererName)]}
                right={[1, ...rows.map((_, i) => i + 2)]}
                rows={[
                  ...pkg.criteria.map((c) => [c.name, `${c.weight}%`, ...rows.map((r) => r.scores[c.id] ?? "—")]),
                  [<strong>Weighted score out of 100</strong>, "", ...rows.map((r) => <strong>{r.total ?? "—"}</strong>)],
                ]}
              />
              <p className="text-xs text-slate-500 mt-2">
                Each criterion is scored out of 10.
                {pkg.criteria.some((c) => c.fromPrice) && " Price is scored as the lowest conforming price ÷ the tendered price × 10."}
                {scoredFirst && ` ${scorers.map((m) => m.name).join(", ")} scored separately before the panel agreed these.`}
              </p>
            </Section>
          )}

          {notes.length > 0 && (
            <Section title="Assessment notes">
              <div className="space-y-3">
                {notes.map((r) => (
                  <div key={r.submission.id}>
                    <div className="text-sm font-medium">{r.submission.tendererName}</div>
                    <FormattedText className="text-sm text-slate-700" text={r.submission.notes!} />
                  </div>
                ))}
              </div>
            </Section>
          )}

          {pkg.panel.length > 0 && (
            <Section title="Evaluation panel">
              <Table
                head={["Name", "Role", "Conflict of interest", "Signature", "Date"]}
                right={[]}
                rows={pkg.panel.map((m) => [m.name, m.role || "—", `${CONFLICT_LABELS[m.conflict]}${m.conflict === "DECLARED" && m.note ? `: ${m.note}` : ""}`, "", ""])}
              />
            </Section>
          )}

          {log.length > 0 && (
            <Section title="Queries and addenda">
              <p className="text-sm text-slate-700">
                {queries.length} {queries.length === 1 ? "query" : "queries"} from tenderers, {queries.filter((q) => q.responseDate).length} answered.
              </p>
              {addenda.length > 0 && (
                <ul className="text-sm text-slate-700 mt-1 space-y-0.5">
                  {addenda.map((a) => (
                    <li key={a.id}>
                      Addendum {a.reference ?? ""} ({formatDate(a.date)}): {a.subject}
                    </li>
                  ))}
                </ul>
              )}
            </Section>
          )}

          <Section title="Approval to award">
            {approved ? (
              <p className="text-sm text-slate-700">
                Approved by {approval!.approverName}
                {approval!.decidedAt && ` on ${formatDate(approval!.decidedAt)}`}, up to {formatCurrency(approval!.amount)} excl. GST.
                {approval!.decisionComment && ` “${approval!.decisionComment}”`}
              </p>
            ) : pkg.awardApprovalRef ? (
              <p className="text-sm text-slate-700">Approval reference: {pkg.awardApprovalRef}</p>
            ) : (
            <div className="grid grid-cols-3 gap-6 text-xs text-slate-500 pt-8">
              {["Name", "Signature", "Date"].map((x) => (
                <div key={x} className="border-t border-slate-400 pt-1">
                  {x}
                </div>
              ))}
            </div>
            )}
          </Section>
        </div>
      </div>
    </div>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="print:break-inside-avoid">
      <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mb-2">{title}</h2>
      {children}
    </section>
  );
}

function Table({ head, rows, right }: { head: string[]; rows: ReactNode[][]; right: number[] }) {
  const align = (i: number) => (right.includes(i) ? "text-right" : "text-left");
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="text-xs text-slate-500 border-b border-slate-300">
            {head.map((h, i) => (
              <th key={i} className={`${TH} ${align(i)}`}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map((row, n) => (
            <tr key={n}>
              {row.map((cell, i) => (
                <td key={i} className={`${TD} ${align(i)}`}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
