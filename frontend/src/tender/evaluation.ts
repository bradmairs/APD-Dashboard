import type { ApprovalRequest, ContractRecord, TenderPanelMember, TenderCriterion, TenderLogEntry, TenderPackage, TenderSubmission } from "../types";
import { requirementsFor } from "../components/ProcurementRequirements";
import { packageValue } from "../procurementPackageItems";
import { formatDate } from "../format";

// Working out a tender from what's been entered: weighted scores and ranks,
// how prices compare, and what the package needs next. Nothing here is saved,
// so a score or rank typed in by hand is never overwritten.

type Submission = Omit<TenderSubmission, "notes">;

export interface EvaluatedSubmission<T extends Submission = Submission> {
  submission: T;
  // Score out of 10 per criterion, including the one worked out from price.
  scores: Record<string, number | null>;
  // Weighted score out of 100: worked out from the criteria, or the one typed
  // in when the package has no criteria. Null until every criterion is scored.
  total: number | null;
  scored: number;
  rank: number | null;
  // Price against the estimate and the lowest conforming price, in percent.
  vsEstimate: number | null;
  vsLowest: number | null;
}

const price = (s: Submission) => (s.tenderPrice === null || s.tenderPrice === "" ? null : Number(s.tenderPrice));
const round = (n: number, dp = 2) => Math.round((n + Number.EPSILON) * 10 ** dp) / 10 ** dp;

export const criteriaTotal = (criteria: Pick<TenderCriterion, "weight">[]) => round(criteria.reduce((sum, c) => sum + (Number(c.weight) || 0), 0));

export function evaluate<T extends Submission>(
  pkg: Pick<TenderPackage, "criteria" | "estimatedValue">,
  submissions: T[]
): EvaluatedSubmission<T>[] {
  const received = submissions.filter((s) => s.stage === "SUBMITTED");
  // Non-conforming tenders don't set the lowest price and aren't ranked.
  const prices = received.filter((s) => s.conforming !== false).map(price).filter((p): p is number => p !== null && p > 0);
  const lowest = prices.length ? Math.min(...prices) : null;
  const estimate = Number(pkg.estimatedValue) || null;
  const weights = criteriaTotal(pkg.criteria);

  const rows: EvaluatedSubmission<T>[] = submissions.map((submission) => {
    const p = price(submission);
    const took = submission.stage === "SUBMITTED";
    const scores: Record<string, number | null> = {};
    for (const c of pkg.criteria) {
      scores[c.id] = c.fromPrice
        ? took && p && lowest ? round(Math.min(10, (lowest / p) * 10)) : null
        : submission.scores[c.id] ?? null;
    }
    const scored = pkg.criteria.filter((c) => scores[c.id] !== null).length;
    let total: number | null = null;
    if (!pkg.criteria.length) total = submission.score === null ? null : Number(submission.score);
    else if (took && scored === pkg.criteria.length && weights > 0) {
      total = round((pkg.criteria.reduce((sum, c) => sum + scores[c.id]! * c.weight, 0) / weights) * 10);
    }
    return {
      submission,
      scores,
      total,
      scored,
      rank: pkg.criteria.length ? null : submission.rank,
      vsEstimate: p !== null && estimate ? round(((p - estimate) / estimate) * 100, 1) : null,
      vsLowest: p !== null && lowest ? round(((p - lowest) / lowest) * 100, 1) : null,
    };
  });

  if (pkg.criteria.length) {
    const ranked = rows.filter((r) => r.total !== null && r.submission.conforming !== false);
    // Equal scores share a rank.
    for (const r of ranked) r.rank = 1 + ranked.filter((o) => o.total! > r.total!).length;
  }
  const place = (r: EvaluatedSubmission<T>) => (r.submission.stage === "SUBMITTED" ? r.rank ?? 1000 : r.submission.stage === "INVITED" ? 2000 : 3000);
  return rows.sort((a, b) => place(a) - place(b));
}

// How many tenders came in: those listed, or the number typed in if higher.
export function submissionCount(pkg: Pick<TenderPackage, "submissionsReceived">, submissions: Pick<TenderSubmission, "stage">[]): number {
  return Math.max(pkg.submissionsReceived ?? 0, submissions.filter((s) => s.stage === "SUBMITTED").length);
}

// Dates are stored as midnight UTC on the day picked, so they're compared as
// plain "yyyy-mm-dd" text.
const day = (iso: string) => iso.slice(0, 10);
const addDays = (iso: string, days: number) => new Date(Date.parse(day(iso)) + days * 86_400_000).toISOString().slice(0, 10);
export const todayIso = () => new Date().toLocaleDateString("en-CA");
const daysTo = (iso: string, today: string) => Math.round((Date.parse(day(iso)) - Date.parse(today)) / 86_400_000);

export function validityExpiry(pkg: Pick<TenderPackage, "closingDate" | "validityDays">): string | null {
  return pkg.closingDate && pkg.validityDays ? addDays(pkg.closingDate, pkg.validityDays) : null;
}

// Allowed between going to market and award, for the "issue by" date, until
// it's loaded from Admin settings (backend/src/tenderDefaults.ts).
export const MARKET_TO_AWARD_MONTHS = 4;
export function issueBy(targetAwardDate: string, months = MARKET_TO_AWARD_MONTHS): string {
  const d = new Date(`${day(targetAwardDate)}T00:00:00Z`);
  const date = d.getUTCDate();
  d.setUTCMonth(d.getUTCMonth() - months);
  if (d.getUTCDate() !== date) d.setUTCDate(0); // 31 August → 30 April
  return d.toISOString().slice(0, 10);
}

// When a tender is flagged as about to close, and its prices as about to run
// out: here, in the bell and in the email digest (backend/src/digest.ts).
export const TENDER_CLOSING_DAYS = 7;
export const VALIDITY_WARNING_DAYS = 21;

// What the bell says about a tender's dates. The same as tenderDates in
// backend/src/digest.ts.
export function tenderDateAlerts(
  pkg: Pick<TenderPackage, "packageNumber" | "title" | "status" | "closingDate" | "validityDays">,
  today = todayIso()
): { what: "closes" | "expires" | "expired"; title: string; date: string }[] {
  if (!pkg.closingDate || (pkg.status !== "ISSUED" && pkg.status !== "EVALUATION")) return [];
  const name = [pkg.packageNumber, pkg.title].filter(Boolean).join(" ");
  const closes = daysTo(pkg.closingDate, today);
  if (pkg.status === "ISSUED" && closes >= 0) return closes <= TENDER_CLOSING_DAYS ? [{ what: "closes", title: `Closing: ${name}`, date: day(pkg.closingDate) }] : [];
  const date = validityExpiry(pkg);
  if (!date) return [];
  const left = daysTo(date, today);
  if (left > VALIDITY_WARNING_DAYS) return [];
  return [left < 0 ? { what: "expired", title: `Prices expired: ${name}`, date } : { what: "expires", title: `Prices expiring: ${name}`, date }];
}

// A saved panel, with what those saved before 5.14 lack.
export const panelOf = (panel: TenderPanelMember[]): Required<TenderPanelMember>[] =>
  panel.map((m) => ({ ...m, id: m.id ?? m.name, userId: m.userId ?? null, scoring: m.scoring !== false }));

// The approval to award a tender: the latest one not withdrawn.
export type AwardApproval = Pick<ApprovalRequest, "status" | "approverName" | "subjectId" | "amount">;
export const awardApproval = (approvals: ApprovalRequest[], packageId: string) =>
  approvals.find((a) => a.entityType === "tenderAward" && a.entityId === packageId && a.status !== "CANCELLED") ?? null;

// Whether it covers awarding to this tenderer at this price. The server
// checks the same (awardNotApproved in backend/src/tenderApproval.ts).
export type AwardState = "none" | "waiting" | "rejected" | "changed" | "approved";
export function awardState(approval: AwardApproval | null, submissionId: string | null, value: number | null): AwardState {
  if (!approval || approval.status === "CANCELLED") return "none";
  if (approval.status === "PENDING") return "waiting";
  if (approval.status === "REJECTED") return "rejected";
  return submissionId && approval.subjectId === submissionId && value !== null && value <= Number(approval.amount) ? "approved" : "changed";
}

export interface TenderPrompt {
  tone: "late" | "soon" | "todo" | "info";
  text: string;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const RECENT_AWARD_DAYS = 90;
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// The contract record that goes with an award: made from it, or one already
// on the project for the same company.
export function contractFor<C extends Pick<ContractRecord, "partyName" | "tenderPackageId">>(
  pkg: Pick<TenderPackage, "id" | "awardedTo">,
  contracts: C[]
): C | undefined {
  return (
    contracts.find((c) => c.tenderPackageId === pkg.id) ??
    contracts.find((c) => !c.tenderPackageId && !!pkg.awardedTo && sameName(c.partyName, pkg.awardedTo))
  );
}

// Tenderers who put in a tender, didn't win and haven't been told.
export function notYetTold<T extends Submission>(pkg: Pick<TenderPackage, "status" | "awardedTo">, submissions: T[]): T[] {
  if (pkg.status !== "AWARDED" || !pkg.awardedTo) return [];
  return submissions.filter((s) => s.stage === "SUBMITTED" && !s.outcomeAdvisedDate && !sameName(s.tendererName, pkg.awardedTo!));
}

// What a tender needs now, most pressing first. The first one is its next step.
export function tenderPrompts(
  pkg: Pick<
    TenderPackage,
    | "id" | "status" | "method" | "closingDate" | "siteBriefingDate" | "targetAwardDate" | "validityDays" | "criteria" | "panel"
    | "submissionsReceived" | "estimatedValue" | "awardedTo" | "awardedValue" | "dateAwarded" | "packageNumber" | "title"
  >,
  submissions: Submission[],
  log: Pick<TenderLogEntry, "kind" | "responseDate">[],
  contracts: Pick<ContractRecord, "partyName" | "tenderPackageId">[],
  today = todayIso(),
  more: { approval?: AwardApproval | null; panelToScore?: number; marketToAwardMonths?: number } = {}
): TenderPrompt[] {
  const out: TenderPrompt[] = [];
  const add = (tone: TenderPrompt["tone"], text: string) => out.push({ tone, text });
  if (pkg.status === "CANCELLED") return out;

  if (pkg.status === "AWARDED") {
    const told = notYetTold(pkg, submissions).length;
    const recent = !!pkg.dateAwarded && daysTo(pkg.dateAwarded, today) >= -RECENT_AWARD_DAYS;
    if (recent && told) add("todo", `Tell ${plural(told, "unsuccessful tenderer")} the outcome`);
    if (recent && pkg.awardedTo && !contractFor(pkg, contracts)) add("info", "No contract record yet");
    return out;
  }

  const value = packageValue(pkg);
  const required = value === null ? [] : requirementsFor(value);
  const closesIn = pkg.closingDate ? daysTo(pkg.closingDate, today) : null;
  const closed = closesIn !== null && closesIn < 0;
  const received = submissionCount(pkg, submissions);
  const openQueries = log.filter((l) => l.kind === "QUERY" && !l.responseDate).length;

  if (pkg.status === "PLANNED") {
    if (pkg.targetAwardDate) {
      const by = issueBy(pkg.targetAwardDate, more.marketToAwardMonths);
      const left = daysTo(by, today);
      add(
        left < 0 ? "late" : left <= 30 ? "soon" : "info",
        left < 0
          ? `Should have gone to market by ${formatDate(by)} to award by ${formatDate(pkg.targetAwardDate)}`
          : `Go to market by ${formatDate(by)} to award by ${formatDate(pkg.targetAwardDate)}`
      );
    }
    if (!pkg.criteria.length) add("todo", "Set the evaluation criteria before it's issued");
  }

  if (pkg.status === "ISSUED") {
    if (closed) add("late", `Closed ${formatDate(pkg.closingDate)}: record the tenders and move to Evaluation`);
    else if (openQueries) add("todo", `Answer ${plural(openQueries, "tenderer query", "tenderer queries")}`);
    if (!closed && pkg.siteBriefingDate) {
      const briefing = daysTo(pkg.siteBriefingDate, today);
      if (briefing >= 0 && briefing <= 14) add("soon", `Site briefing ${briefing === 0 ? "today" : formatDate(pkg.siteBriefingDate)}`);
    }
    if (closesIn !== null && !closed) {
      add(closesIn <= TENDER_CLOSING_DAYS ? "soon" : "info", closesIn === 0 ? "Closes today" : `Closes in ${plural(closesIn, "day")}`);
    }
    if (closesIn === null) add("todo", "Add the closing date");
  }

  if (pkg.status === "EVALUATION") {
    const expiry = validityExpiry(pkg);
    const left = expiry ? daysTo(expiry, today) : null;
    if (left !== null && left < 0) add("late", `Tender validity ran out ${formatDate(expiry)}: ask tenderers to extend`);
    else if (left !== null && left <= VALIDITY_WARNING_DAYS) add("soon", `Tender validity runs out ${formatDate(expiry)}`);
    const tenders = submissions.filter((s) => s.stage === "SUBMITTED");
    const undeclared = pkg.panel.filter((m) => m.conflict === "NOT_DECLARED").length;
    if (undeclared) add("todo", `${plural(undeclared, "panel member")} still to declare conflicts of interest`);
    const unchecked = tenders.filter((s) => s.conforming === null).length;
    if (!tenders.length) add("todo", "Record the tenders received");
    else {
      if (unchecked) add("todo", `Check ${plural(unchecked, "tender")} for conformance`);
      const rows = evaluate(pkg, tenders);
      const unscored = rows.filter((r) => r.total === null && r.submission.conforming !== false).length;
      const recommended = tenders.find((s) => s.recommended);
      if (unscored) {
        if (more.panelToScore) add("todo", `${plural(more.panelToScore, "panel member")} still to score`);
        else if (pkg.criteria.length && pkg.panel.length) add("todo", `Agree the final scores for ${plural(unscored, "tender")}`);
        else add("todo", `Finish scoring ${plural(unscored, "tender")}`);
      } else if (!recommended) add("todo", "Choose the recommended tenderer");
      else {
        const approval = more.approval ?? null;
        const state = awardState(approval, recommended.id, price(recommended));
        if (state === "none") add("todo", "Request approval to award");
        if (state === "waiting") add("info", `Waiting on ${approval!.approverName} to approve the award`);
        if (state === "rejected") add("soon", `${approval!.approverName} didn't approve the award`);
        if (state === "changed") add("soon", "The recommendation has changed since it was approved: ask again");
        if (state === "approved") add("todo", `Approved by ${approval!.approverName}: ready to award`);
      }
    }
    if (pkg.targetAwardDate && daysTo(pkg.targetAwardDate, today) < 0) add("late", `Was due to be awarded by ${formatDate(pkg.targetAwardDate)}`);
  }

  // Against the procurement requirements chart for its value.
  if (required.includes("Min 3 Responses") && received < 3 && (pkg.status === "EVALUATION" || closed)) {
    add("soon", `${plural(received, "response")}: at least 3 are needed at this value`);
  }
  if (required.includes("Open Tender") && pkg.method !== "OPEN" && pkg.method !== "EXPRESSION_OF_INTEREST") add("soon", "An open tender is needed at this value");
  if (required.includes("Select or Open Tender") && pkg.method === "DIRECT_ENGAGE") add("soon", "A select or open tender is needed at this value");

  const order = { late: 0, soon: 1, todo: 2, info: 3 };
  return out.map((p, i) => ({ p, i })).sort((a, b) => order[a.p.tone] - order[b.p.tone] || a.i - b.i).map((x) => x.p);
}

export const PROMPT_COLORS: Record<TenderPrompt["tone"], string> = {
  late: "text-red-700 dark:text-red-400",
  soon: "text-amber-700 dark:text-amber-400",
  todo: "text-blue-700 dark:text-blue-300",
  info: "text-slate-600 dark:text-slate-300",
};
export const PROMPT_ICONS: Record<TenderPrompt["tone"], string> = { late: "alert", soon: "clock", todo: "chevronRight", info: "calendar" };

// A price difference in words: "4.2% over", "on estimate".
export function difference(percent: number | null, exact: string): string {
  if (percent === null) return "";
  if (percent === 0) return exact;
  return `${Math.abs(percent)}% ${percent > 0 ? "over" : "under"}`;
}
