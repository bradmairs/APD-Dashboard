// The parts of a tender package kept as JSON: how it's evaluated and by whom.
// Each reader returns the cleaned value, or a message saying what's wrong.

// An award's entityType under Approvals (tenderApproval.ts).
export const TENDER_AWARD = "tenderAward";

export interface TenderCriterion {
  id: string;
  name: string;
  // Percent. The app asks for a total of 100.
  weight: number;
  // Scored from the tendered prices, not by hand.
  fromPrice: boolean;
}

export const CONFLICT_ANSWERS = ["NOT_DECLARED", "NONE", "DECLARED"] as const;
export interface TenderPanelMember {
  id: string;
  name: string;
  // Their account, when they have one: then only they enter their scores.
  userId: string | null;
  // Scores the tenders (a probity adviser, say, doesn't).
  scoring: boolean;
  role: string;
  conflict: (typeof CONFLICT_ANSWERS)[number];
  note: string;
}

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const isRow = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

export function readCriteria(value: unknown): TenderCriterion[] | string {
  if (!Array.isArray(value) || value.length > 20 || !value.every(isRow)) return "Criteria must be a list of up to 20";
  const out: TenderCriterion[] = [];
  for (const row of value) {
    const id = text(row.id, 40);
    const name = text(row.name, 120);
    const weight = Number(row.weight);
    if (!name) return "Each criterion needs a name";
    if (!/^[\w-]+$/.test(id) || out.some((c) => c.id === id)) return "Each criterion needs its own id";
    if (!Number.isFinite(weight) || weight <= 0 || weight > 100) return `The weighting for "${name}" must be more than 0 and no more than 100`;
    out.push({ id, name, weight, fromPrice: row.fromPrice === true });
  }
  if (out.filter((c) => c.fromPrice).length > 1) return "Only one criterion can be scored from price";
  return out;
}

export function readPanel(value: unknown): TenderPanelMember[] | string {
  if (!Array.isArray(value) || value.length > 20 || !value.every(isRow)) return "The panel must be a list of up to 20 people";
  const out: TenderPanelMember[] = [];
  for (const row of value) {
    const name = text(row.name, 120);
    if (!name) return "Each panel member needs a name";
    // Panels saved before 5.14 have no ids: the name stands in for one.
    const id = text(row.id, 120) || name;
    if (out.some((m) => m.id === id)) return `${name} is on the panel twice`;
    const conflict = CONFLICT_ANSWERS.find((c) => c === row.conflict);
    if (!conflict) return "Choose a conflict of interest answer for each panel member";
    out.push({ id, name, userId: text(row.userId, 60) || null, scoring: row.scoring !== false, role: text(row.role, 120), conflict, note: text(row.note, 1000) });
  }
  return out;
}

// A saved panel, with what those saved before 5.14 lack.
export const panelOf = (saved: unknown): TenderPanelMember[] =>
  (Array.isArray(saved) ? (saved as TenderPanelMember[]) : []).map((m) => ({ ...m, id: m.id ?? m.name, userId: m.userId ?? null, scoring: m.scoring !== false }));

export const criteriaOf = (saved: unknown) => (Array.isArray(saved) ? (saved as TenderCriterion[]) : []);

// The panel members who haven't scored every tender on every criterion. Price
// and non-conforming tenders need no scores.
export function membersToScore(
  pkg: { criteria: unknown; panel: unknown },
  submissions: { id: string; stage: string; conforming: boolean | null }[],
  rows: { tenderSubmissionId: string; memberId: string; scores: unknown }[]
): string[] {
  const criteria = criteriaOf(pkg.criteria).filter((c) => !c.fromPrice);
  const tenders = submissions.filter((s) => s.stage === "SUBMITTED" && s.conforming !== false);
  if (!criteria.length || !tenders.length) return [];
  return panelOf(pkg.panel)
    .filter((m) => m.scoring)
    .filter((m) =>
      tenders.some((t) => {
        const scores = (rows.find((r) => r.memberId === m.id && r.tenderSubmissionId === t.id)?.scores ?? {}) as Record<string, number>;
        return criteria.some((c) => scores[c.id] === undefined);
      })
    )
    .map((m) => m.id);
}

// Scores sent for some of the criteria, laid over those already there, so two
// people scoring different criteria don't undo each other. Null clears one.
export function mergeScores(before: unknown, change: unknown): Record<string, number> | string {
  if (!isRow(change) || Object.keys(change).length > 20) return "Scores must be given by criterion";
  const out: Record<string, number> = { ...(isRow(before) ? (before as Record<string, number>) : {}) };
  for (const [id, value] of Object.entries(change)) {
    if (!/^[\w-]{1,40}$/.test(id) || id === "__proto__") return "Scores must be given by criterion";
    if (value === null || value === "") {
      delete out[id];
      continue;
    }
    const score = Number(value);
    if (!Number.isFinite(score) || score < 0 || score > 10) return "Each score must be between 0 and 10";
    out[id] = score;
  }
  return out;
}
