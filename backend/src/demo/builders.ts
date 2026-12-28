import { Prisma, PrismaClient, Project } from "@prisma/client";
import { buildAutofill } from "../monthlyReport/autofill";
import { healthToRag, MonthlyReportContent } from "../monthlyReport/model";
import { sizeProject } from "../governance/meta";
import { demoPdf, demoPhotoPng, writeDemoFile } from "./files";
import { siteVisitPhotoUploadDir } from "../upload";

// The evaluation set-up the demo tenders share.
export const DEMO_CRITERIA = [
  { id: "price", name: "Price", weight: 40, fromPrice: true },
  { id: "experience", name: "Experience and past performance", weight: 20, fromPrice: false },
  { id: "method", name: "Methodology and program", weight: 25, fromPrice: false },
  { id: "safety", name: "Safety, quality and environment", weight: 15, fromPrice: false },
];
export const demoScores = (experience: number, method: number, safety: number) => ({ experience, method, safety });
export const demoPanel = (chair: { id: string; name: string }, engineer: { id?: string; name: string }, last: "NONE" | "NOT_DECLARED" = "NONE") => [
  { id: "chair", name: chair.name, userId: chair.id, scoring: true, role: "Chair", conflict: "NONE", note: "" },
  { id: "technical", name: engineer.name, userId: engineer.id ?? null, scoring: true, role: "Technical", conflict: "NONE", note: "" },
  { id: "probity", name: "Procurement Advisor", userId: null, scoring: false, role: "Probity", conflict: last, note: "" },
];

// Helpers the demo projects are built from. Dates are relative to when demo
// data is turned on, so it always looks current.

export interface Person {
  id: string;
  name: string;
}
export interface DemoUsers {
  nguyen: Person;
  patel: Person;
  wilson: Person;
  admin: Person;
  obrien: Person;
  thompson: Person;
  viewer: Person;
}
export interface DemoContext {
  prisma: PrismaClient;
  project: Project;
  users: DemoUsers;
  now: Date;
}

const DAY = 86400000;
export function day(now: Date, offset: number): Date {
  const d = new Date(now.getTime() + offset * DAY);
  d.setUTCHours(0, 0, 0, 0);
  return d;
}
export function monthStart(now: Date, offset: number): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
}
const monthKey = (d: Date) => d.toISOString().slice(0, 7);

// Backdates createdAt so lists and timelines look lived-in.
export function at(now: Date, offset: number) {
  return { createdAt: day(now, offset) };
}

// --- Schedule -----------------------------------------------------------
// [task, original offset, forecast offset, actual offset | null, % complete, notes?]
export type MilestoneRow = [string, number, number, number | null, number, string?];
export async function milestones(c: DemoContext, rows: MilestoneRow[]) {
  await c.prisma.milestone.createMany({
    data: rows.map(([task, orig, fc, actual, pct, notes], i) => ({
      projectId: c.project.id,
      wbsItem: String(i + 1),
      taskActivity: task,
      percentComplete: pct,
      startDate: day(c.now, orig - 90),
      originalCompletion: day(c.now, orig),
      forecastedCompletion: day(c.now, fc),
      actualCompletion: actual === null ? null : day(c.now, actual),
      notes: notes ?? null,
      sortOrder: i,
    })),
  });
}

// --- Cash flow: an S-curve from one month to another --------------------
// Months before this one are actuals (with a little noise), the rest
// forecasts.
export async function cashFlow(c: DemoContext, fromMonth: number, toMonth: number, total: number) {
  const n = toMonth - fromMonth + 1;
  const weights = Array.from({ length: n }, (_, i) => {
    const t = (i + 0.5) / n;
    return Math.sin(Math.PI * t) ** 1.6 + 0.08;
  });
  const sum = weights.reduce((a, b) => a + b, 0);
  const rows: Prisma.CashFlowEntryCreateManyInput[] = [];
  weights.forEach((w, i) => {
    const offset = fromMonth + i;
    const planned = Math.round((total * w) / sum / 100) * 100;
    const actual = offset < 0;
    const noise = actual ? 0.94 + ((i * 37) % 13) / 100 : 1;
    rows.push({ projectId: c.project.id, month: monthStart(c.now, offset), type: actual ? "ACTUAL" : "FORECAST", amount: Math.round(planned * noise) });
    // Past months keep what was forecast too, for forecast-vs-actual charts.
    if (actual) rows.push({ projectId: c.project.id, month: monthStart(c.now, offset), type: "FORECAST", amount: planned });
  });
  await c.prisma.cashFlowEntry.createMany({ data: rows });
}

// --- Monthly reports, built the way the app builds them -----------------
export async function monthlyReports(
  c: DemoContext,
  monthsBack: number[],
  opts: {
    logged: number; // how many of the oldest are logged
    author: Person;
    extra: (content: MonthlyReportContent, i: number) => void;
  }
) {
  let previous: MonthlyReportContent | null = null;
  const [milestoneRows, cash, risks, tasks] = await Promise.all([
    c.prisma.milestone.findMany({ where: { projectId: c.project.id }, orderBy: { sortOrder: "asc" } }),
    c.prisma.cashFlowEntry.findMany({ where: { projectId: c.project.id } }),
    c.prisma.risk.findMany({ where: { projectId: c.project.id } }),
    c.prisma.task.findMany({ where: { projectId: c.project.id } }),
  ]);
  const p = c.project;
  for (const [i, back] of monthsBack.entries()) {
    const month = monthStart(c.now, -back);
    const { content } = buildAutofill(
      {
        project: {
          ...p,
          budget: p.budget === null ? null : Number(p.budget),
          latestApprovedBudget: p.latestApprovedBudget === null ? null : Number(p.latestApprovedBudget),
        },
        milestones: milestoneRows,
        cashFlow: cash.map((e) => ({ month: e.month, type: e.type, amount: Number(e.amount) })),
        risks,
        tasks,
      },
      monthKey(month),
      previous
    );
    opts.extra(content, i);
    previous = content;
    await c.prisma.monthlyReport.create({
      data: {
        projectId: p.id,
        reportingMonth: month,
        projectPhase: content.projectPhase.trim() || "-",
        currentStatus: content.currentStatus.trim() || "-",
        recentlyCompleted: content.recentlyCompleted || null,
        monthlyLookahead: content.monthlyLookahead || null,
        budgetHealth: healthToRag(content.budgetHealth),
        budgetComments: content.budgetComments || null,
        scheduleHealth: healthToRag(content.scheduleHealth),
        scheduleComments: content.scheduleComments || null,
        content: content as unknown as Prisma.InputJsonValue,
        loggedAt: i < opts.logged ? day(c.now, -back * 30 + 34) : null,
        createdById: opts.author.id,
        authorName: opts.author.name,
        createdAt: day(c.now, -back * 30 + 32),
      },
    });
  }
}

// --- Files --------------------------------------------------------------
export async function pdfAttachment(c: DemoContext, name: string, lines: string[], by: Person, extra: { rfiId?: string; meetingMinutesId?: string } = {}) {
  const file = writeDemoFile(c.project.id, ".pdf", demoPdf(name.replace(/\.pdf$/, ""), lines));
  return c.prisma.attachment.create({
    data: { projectId: c.project.id, ...file, originalName: name, mimeType: "application/pdf", uploadedById: by.id, uploadedByName: by.name, ...extra },
  });
}

export async function siteVisit(
  c: DemoContext,
  offset: number,
  location: string,
  by: Person,
  text: { notes: string; discussion?: string; outcomes?: string },
  photos: { name: string; lat: number; lng: number }[]
) {
  const visit = await c.prisma.siteVisit.create({
    data: {
      projectId: c.project.id,
      visitDate: day(c.now, offset),
      location,
      notes: text.notes,
      discussionNotes: text.discussion ?? null,
      outcomesAndActions: text.outcomes ?? null,
      visitedById: by.id,
      visitedByName: by.name,
    },
  });
  for (const [i, ph] of photos.entries()) {
    const file = writeDemoFile(c.project.id, ".png", demoPhotoPng(i + Math.abs(offset)), siteVisitPhotoUploadDir(c.project.id, visit.id));
    await c.prisma.siteVisitPhoto.create({
      data: {
        siteVisitId: visit.id,
        ...file,
        originalName: ph.name,
        mimeType: "image/png",
        latitude: ph.lat,
        longitude: ph.lng,
        takenAt: day(c.now, offset),
        uploadedById: by.id,
        uploadedByName: by.name,
      },
    });
  }
  return visit;
}

// --- Gateways -----------------------------------------------------------
export async function sizing(c: DemoContext, ratings: Record<string, "LOW" | "MODERATE" | "HIGH">, by: Person, extra: Partial<Prisma.ProjectSizingUncheckedCreateInput> = {}) {
  const s = sizeProject(ratings);
  await c.prisma.projectSizing.create({
    data: {
      projectId: c.project.id,
      pathway: "STANDARD",
      businessArea: "Asset & Project Delivery",
      proposalAuthor: by.name,
      dateAssessed: day(c.now, -400),
      assessmentStage: "Stage 1 Initiate",
      ratings,
      comments: {},
      score: s.score,
      calculatedCategory: s.calculated,
      updatedByName: by.name,
      ...extra,
    },
  });
}

const ROLES_STANDARD = ["pm", "sponsor", "seniorUser", "supplierPlan", "supplierDeliver"];
export async function endorsedGateway(c: DemoContext, gateway: number, offset: number, people: { pm: Person; sponsor: string; director: string }, opts: { endorsed?: boolean; recommendation?: string; conditions?: string } = {}) {
  const date = day(c.now, offset).toISOString().slice(0, 10);
  const endorsed = opts.endorsed ?? true;
  const questions = gateway === 5 ? ["delivered", "closeout", "documents"] : ["scope", "costing", "dates", "governance", "risks", "documents"];
  const names: Record<string, string> = {
    pm: people.pm.name,
    sponsor: people.sponsor,
    seniorUser: "T. Morgan (Operations)",
    supplierPlan: "D. Kaur (Planning)",
    supplierDeliver: people.director,
  };
  const roles = gateway === 5 ? ROLES_STANDARD.filter((r) => r !== "pm") : ROLES_STANDARD;
  await c.prisma.gatewayAssessment.create({
    data: {
      projectId: c.project.id,
      gateway,
      handover: gateway === 3 ? "APD" : gateway === 5 ? "OPERATIONS" : "NO",
      assessmentDate: day(c.now, offset - 14),
      preparedBy: people.pm.name,
      answers: Object.fromEntries(questions.map((q, i) => [q, { confidence: i === 1 && !endorsed ? "MEDIUM" : "HIGH", comments: q === "documents" ? "All phase documents linked in TRIM." : "" }])),
      endorsements: endorsed
        ? Object.fromEntries(roles.map((r) => [r, { name: names[r], decision: r === "seniorUser" && gateway === 3 ? "YES_WITH_CONDITIONS" : "YES", comments: r === "seniorUser" && gateway === 3 ? "Operations to review the control philosophy before tender." : "", date }]))
        : { pm: { name: people.pm.name, decision: "YES", date } },
      handoverAnswers: gateway === 3 || gateway === 5
        ? Object.fromEntries(["tracker", "assumptions", "risks", "deliver"].map((k) => [k, { answer: endorsed ? "YES" : "" }]))
        : {},
      receivingLead: gateway === 3 ? `${people.director} (Delivery)` : gateway === 5 ? "T. Morgan (Operations)" : null,
      handoverAcceptedDate: (gateway === 3 || gateway === 5) && endorsed ? day(c.now, offset) : null,
      recommendation: opts.recommendation ?? "PROCEED",
      conditions: opts.conditions ?? null,
      pscChair: endorsed ? "PSC Chair – L. Harding" : null,
      pscDecision: endorsed ? "ENDORSED" : null,
      pscDate: endorsed ? day(c.now, offset) : null,
      delegateName: endorsed ? "General Manager Infrastructure" : null,
      delegateDecision: endorsed ? "ENDORSED" : null,
      delegateDate: endorsed ? day(c.now, offset + 7) : null,
      updatedByName: people.pm.name,
    },
  });
}

export async function trackerDocs(c: DemoContext, docs: [string, string, string | null, number | null][], by: Person) {
  // [docKey, status, link, reviewed offset]
  await c.prisma.gatewayDocument.createMany({
    data: docs.map(([docKey, status, link, reviewed]) => ({
      projectId: c.project.id,
      docKey,
      status,
      link,
      reviewedBy: reviewed === null ? null : "D. Kaur",
      reviewDate: reviewed === null ? null : day(c.now, reviewed),
      updatedByName: by.name,
    })),
  });
}

// --- Activity -----------------------------------------------------------
export async function activity(c: DemoContext, rows: [number, Person, string][]) {
  await c.prisma.activityLog.createMany({
    data: rows.map(([offset, by, action]) => ({
      projectId: c.project.id,
      projectName: c.project.name,
      userId: by.id,
      userName: by.name,
      action,
      createdAt: day(c.now, offset),
    })),
  });
}
