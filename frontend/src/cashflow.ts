import { CashFlowEntry } from "./types";

export function expenditureToDate(entries: CashFlowEntry[]): number {
  return entries
    .filter((e) => e.type === "ACTUAL")
    .reduce((sum, e) => sum + Number(e.amount), 0);
}

// The Estimate at Completion: actual spend plus what's still forecast for
// the rest of the project. Summing every ACTUAL and every FORECAST entry
// independently double-counts any month that has both — a forecast entered
// ahead of time is normally left in place after its own actual lands, the
// same way the cumulative-spend S-curve treats it (see
// charts/cumulativeSpend.ts's monthlyContributions) — so this applies the
// same "actual supersedes that month's forecast" rule before summing.
export function forecastAtCompletion(entries: CashFlowEntry[]): number {
  const byMonth = new Map<string, { actual?: number; forecast?: number }>();
  for (const entry of entries) {
    const bucket = byMonth.get(entry.month) || {};
    if (entry.type === "ACTUAL") bucket.actual = Number(entry.amount);
    else bucket.forecast = Number(entry.amount);
    byMonth.set(entry.month, bucket);
  }
  let total = 0;
  for (const { actual, forecast } of byMonth.values()) {
    total += actual ?? forecast ?? 0;
  }
  return total;
}

// The cash flow entries for the `months` calendar months nearest the current
// month (ties go to the earlier month, so recent actuals win over far
// forecasts), in their original order. Used for the Cash Flow list's
// collapsed view: the latest actuals and the next forecasts, rather than the
// first few months of the project.
export function entriesNearestNow(
  entries: CashFlowEntry[],
  months: number,
  now: Date = new Date()
): CashFlowEntry[] {
  const monthIndex = (key: string) => {
    const [y, m] = key.substring(0, 7).split("-").map(Number);
    return y * 12 + (m - 1);
  };
  const current = now.getFullYear() * 12 + now.getMonth();
  const keys = Array.from(new Set(entries.map((e) => e.month.substring(0, 7))));
  const nearest = new Set(
    keys
      .sort((a, b) => {
        const da = Math.abs(monthIndex(a) - current);
        const db = Math.abs(monthIndex(b) - current);
        return da - db || monthIndex(a) - monthIndex(b);
      })
      .slice(0, months)
  );
  return entries.filter((e) => nearest.has(e.month.substring(0, 7)));
}

// Australian financial year (July to June) a month falls in: "2026-27".
export function financialYearOf(month: string): string {
  const [y, m] = month.split("-").map(Number);
  const start = m >= 7 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

// Its twelve months, "2026-07" to "2027-06".
export function financialYearMonths(fy: string): string[] {
  const start = Number(fy.slice(0, 4));
  return Array.from({ length: 12 }, (_, i) => (i < 6 ? `${start}-${String(i + 7).padStart(2, "0")}` : `${start + 1}-${String(i - 5).padStart(2, "0")}`));
}

// How a financial year is heading: planned, spent, and what the year should
// come to (each project's actual for a month, or its forecast where there's no
// actual, as in forecastAtCompletion). `missing` lists the months already
// finished that have a forecast but no actual. `today` is "YYYY-MM".
export function yearOutlook(entries: CashFlowEntry[], fy: string, today: string) {
  const inYear = entries.filter((e) => financialYearOf(e.month) === fy);
  const sum = (type: CashFlowEntry["type"]) => inYear.filter((e) => e.type === type).reduce((t, e) => t + Number(e.amount), 0);
  const key = (e: CashFlowEntry) => `${e.projectId} ${e.month.slice(0, 7)}`;
  const withActual = new Set(inYear.filter((e) => e.type === "ACTUAL").map(key));
  const waiting = inYear.filter((e) => e.type !== "ACTUAL" && !withActual.has(key(e)));
  const actual = sum("ACTUAL");
  return {
    planned: sum("FORECAST"),
    actual,
    expected: actual + waiting.reduce((t, e) => t + Number(e.amount), 0),
    missing: waiting
      .filter((e) => e.month.slice(0, 7) < today && Number(e.amount) !== 0)
      .map((e) => ({ projectId: e.projectId, month: e.month.slice(0, 7) }))
      .sort((a, b) => b.month.localeCompare(a.month)),
  };
}
