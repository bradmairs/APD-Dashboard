import { jsPDF } from "jspdf";
import gvwLogo from "./assets/gvw-logo.webp";
import { formatDate } from "./format";
import type { Portfolio } from "./portfolio";
import { RAG_LABELS } from "./ragMeta";
import { riskBand } from "./riskScoring";
import { STATUS_LABELS } from "./statusMeta";
import type { RagStatus } from "./types";

type Rgb = [number, number, number];
const NAVY: Rgb = [18, 57, 91];
const INK: Rgb = [30, 41, 59];
const MUTED: Rgb = [90, 104, 122];
const LINE: Rgb = [220, 228, 236];
const RAG: Record<RagStatus, Rgb> = { GREEN: [22, 128, 61], AMBER: [217, 119, 6], RED: [200, 30, 30] };

const money = (n: number | null) =>
  n === null ? "-" : Math.abs(n) >= 1e6 ? `${n < 0 ? "-" : ""}$${(Math.abs(n) / 1e6).toFixed(2)}M` : `${n < 0 ? "-" : ""}$${Math.round(Math.abs(n) / 1000).toLocaleString("en-AU")}k`;

// The PDF's built-in font only has Western European letters.
const plain = (s: string) =>
  s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-").replace(/…/g, "...").replace(/→/g, "to").replace(/\s+/g, " ").replace(/[^\x20-\x7e\u00a0-\u00ff]/g, "").trim();

// Every open project on one A4 page, for management. Always one page: the
// rows close up as projects are added, and past what fits the ones in best
// health are counted rather than listed.
export function buildPortfolioPdf(portfolio: Portfolio, logo?: string): jsPDF {
  const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const [W, H, M] = [297, 210, 12];
  const right = W - M;

  const text = (value: string, x: number, y: number, o: { size?: number; bold?: boolean; color?: Rgb; align?: "left" | "right"; width?: number } = {}) => {
    pdf.setFont("helvetica", o.bold ? "bold" : "normal");
    pdf.setFontSize(o.size ?? 8);
    pdf.setTextColor(...(o.color ?? INK));
    let s = plain(value);
    if (o.width && pdf.getTextWidth(s) > o.width) {
      while (s && pdf.getTextWidth(`${s}...`) > o.width) s = s.slice(0, -1);
      s = `${s.trimEnd()}...`;
    }
    pdf.text(s, x, y, { align: o.align ?? "left" });
  };
  const rule = (y: number, x1 = M, x2 = right) => {
    pdf.setDrawColor(...LINE);
    pdf.setLineWidth(0.2);
    pdf.line(x1, y, x2, y);
  };
  const rag = (status: RagStatus, x: number, y: number, size: number) => {
    pdf.setFillColor(...RAG[status]);
    pdf.circle(x + 1.3, y - size * 0.12, 1.2, "F");
    // In words too, for a black and white print.
    text(RAG_LABELS[status], x + 3.6, y, { size });
  };

  // ---- Heading ----
  if (logo) pdf.addImage(logo, "PNG", right - 24, 7, 24, (24 * logoSize.height) / logoSize.width);
  text("Portfolio summary", M, 15, { size: 17, bold: true, color: NAVY });
  text(`Asset & Project Delivery · ${formatDate(new Date().toISOString())} · amounts exclude GST`, M, 20.5, { size: 8.5, color: MUTED });

  // ---- Totals ----
  const { projects, risks, milestones } = portfolio;
  const count = (s: RagStatus) => projects.filter((p) => p.health.overall === s).length;
  const withBoth = projects.filter((p) => p.budget !== null && p.forecast !== null);
  const sum = (of: (p: (typeof projects)[number]) => number | null, list = projects) => list.reduce((n, p) => n + (of(p) ?? 0), 0);
  const over = sum((p) => p.forecast, withBoth) - sum((p) => p.budget, withBoth);
  const totals: [string, string, Rgb?][] = [
    ["Open projects", String(projects.length)],
    ["Red", String(count("RED")), RAG.RED],
    ["Amber", String(count("AMBER")), RAG.AMBER],
    ["Green", String(count("GREEN")), RAG.GREEN],
    ["Approved budget", money(sum((p) => p.budget))],
    ["Spent to date", money(sum((p) => p.spent))],
    ["Forecast against budget", withBoth.length ? `${money(Math.abs(over))} ${over > 0 ? "over" : "under"}` : "-", over > 0 ? RAG.RED : undefined],
  ];
  const box = (right - M + 2.5) / 7;
  totals.forEach(([label, value, color], i) => {
    const x = M + i * box;
    pdf.setFillColor(241, 246, 250);
    pdf.roundedRect(x, 27, box - 2.5, 15, 1.5, 1.5, "F");
    text(value, x + 3, 34, { size: 12.5, bold: true, color: color ?? NAVY });
    text(label, x + 3, 39, { size: 7.5, color: MUTED });
  });

  // ---- Projects ----
  const top = 50;
  // Six risks and milestones, or more when there are few enough projects.
  const spare = H - 14 - 8 - 8 - (top + 3) - projects.length * 6.2;
  const LISTS = Math.max(6, Math.min(Math.floor(spare / 5), Math.max(risks.length, milestones.length), 16));
  const roomy = top + 3 + Math.max(projects.length, 1) * 6.2 + 12;
  const listsTop = Math.min(H - 14 - LISTS * 5 - 8, roomy);
  const space = listsTop - 8 - (top + 3);
  const fits = Math.floor(space / 3.9);
  const shown = projects.length > fits ? projects.slice(0, fits - 1) : projects;
  const lines = Math.max(shown.length + (shown.length < projects.length ? 1 : 0), 1);
  const row = Math.min(6.2, space / lines);
  const size = Math.min(8.5, Math.max(6.6, row * 1.55));
  const cols = [
    { title: "Project", x: M },
    { title: "Stage", x: 92 },
    { title: "Manager", x: 121 },
    { title: "Overall", x: 153 },
    { title: "Schedule", x: 170 },
    { title: "Budget", x: 187 },
    { title: "Risk", x: 204 },
    { title: "Approved", x: 237, align: "right" as const },
    { title: "Forecast", x: 258, align: "right" as const },
    { title: "Completion", x: right, align: "right" as const },
  ];
  for (const c of cols) text(c.title, c.x, top, { size: 7.5, bold: true, color: MUTED, align: c.align });
  rule(top + 1.8);
  shown.forEach((p, i) => {
    const y = top + 2 + (i + 1) * row - row * 0.3;
    text(p.project.name, M, y, { size, bold: true, width: 77 });
    text(STATUS_LABELS[p.project.status], cols[1].x, y, { size, width: 27 });
    text(p.project.projectManager ?? "-", cols[2].x, y, { size, width: 30 });
    (["overall", "schedule", "budget", "risk"] as const).forEach((k, j) => rag(p.health[k], cols[3 + j].x, y, size));
    text(money(p.budget), cols[7].x, y, { size, align: "right" });
    text(money(p.forecast), cols[8].x, y, { size, align: "right", ...(p.forecast !== null && p.budget !== null && p.forecast > p.budget && { color: RAG.RED, bold: true }) });
    text(p.completion ? formatDate(p.completion) : "-", right, y, { size, align: "right" });
    rule(top + 2 + (i + 1) * row);
  });
  if (!projects.length) text("No open projects.", M, top + 7, { color: MUTED });
  if (shown.length < projects.length) {
    const rest = projects.slice(shown.length);
    const kinds = (["RED", "AMBER", "GREEN"] as const).flatMap((s) => {
      const n = rest.filter((p) => p.health.overall === s).length;
      return n ? [`${n} ${RAG_LABELS[s].toLowerCase()}`] : [];
    });
    text(`And ${rest.length} more: ${kinds.join(", ")}.`, M, top + 2 + lines * row - row * 0.3, { size, color: MUTED });
  }

  // ---- Risks and milestones, side by side ----
  const half = (right - M - 8) / 2;
  const second = M + half + 8;
  const list = (title: string, x: number, rows: ((y: number) => void)[], empty: string) => {
    text(title, x, listsTop, { size: 9.5, bold: true, color: NAVY });
    rule(listsTop + 1.8, x, x + half);
    rows.forEach((draw, i) => draw(listsTop + 6.5 + i * 5));
    if (!rows.length) text(empty, x, listsTop + 6.5, { color: MUTED });
  };
  const more = (n: number) => (n > LISTS ? ` (${LISTS} of ${n})` : "");
  list(
    `Top risks${more(risks.length)}`, M,
    risks.slice(0, LISTS).map((r) => (y) => {
      const band = riskBand(r.score);
      text(band, M, y, { bold: true, color: band === "Critical" ? RAG.RED : band === "High" ? RAG.AMBER : MUTED });
      text(r.title, M + 15, y, { width: half - 70 });
      text(r.project, M + half, y, { color: MUTED, align: "right", width: 52 });
    }),
    "No open risks."
  );
  list(
    `Milestones: next 90 days, then overdue${more(milestones.length)}`, second,
    milestones.slice(0, LISTS).map((m) => (y) => {
      text(formatDate(m.date), second, y, { bold: true, color: m.late ? RAG.RED : INK });
      text(m.name + (m.late ? " (overdue)" : m.moved > 0 ? ` (${m.moved} days later than planned)` : ""), second + 20, y, { width: half - 75 });
      text(m.project, second + half, y, { color: MUTED, align: "right", width: 52 });
    }),
    "None due."
  );

  text("Health compares time elapsed and forecast cost with what was approved, and open risks. Projects needing most attention come first.", M, H - 7, { size: 7, color: MUTED });
  return pdf;
}

const logoSize = { width: 1, height: 1 };

// PDFs can't hold WebP pictures, so the logo is redrawn as PNG.
async function logoPng(): Promise<string | undefined> {
  try {
    const img = new Image();
    img.src = gvwLogo;
    await img.decode();
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [logoSize.width, logoSize.height] = [img.naturalWidth, img.naturalHeight];
    canvas.getContext("2d")!.drawImage(img, 0, 0);
    return canvas.toDataURL("image/png");
  } catch {
    return undefined;
  }
}

export async function downloadPortfolioPdf(portfolio: Portfolio) {
  buildPortfolioPdf(portfolio, await logoPng()).save(`portfolio-summary-${new Date().toLocaleDateString("en-CA")}.pdf`);
}
