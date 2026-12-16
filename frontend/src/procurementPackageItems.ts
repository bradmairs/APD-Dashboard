import {
  PROCUREMENT_BANDS,
  PROCUREMENT_REQUIREMENTS,
  ProcurementBand,
  bandFor,
  requirementsFor,
} from "./components/ProcurementRequirements";
import type { ChecklistItem, ChecklistItemInput, TenderPackage } from "./types";

// Ties GVW's procurement requirements chart to each tender package: the
// package's band, the Procurement Checklist items its band needs (titled
// "<package number> – <requirement>") and which of those are missing,
// e.g. after the package's value moves into a different band.

type PackageLike = Pick<TenderPackage, "packageNumber" | "title" | "awardedValue" | "estimatedValue">;
type ItemLike = Pick<ChecklistItem, "phase" | "title">;

// The value the band is judged on: the awarded value once known, else the estimate.
export function packageValue(t: PackageLike): number | null {
  const v = t.awardedValue ?? t.estimatedValue;
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function packagePrefix(t: PackageLike): string {
  return (t.packageNumber || t.title).trim();
}

export function requirementItemTitle(t: PackageLike, requirement: string): string {
  return `${packagePrefix(t)} – ${requirement}`;
}

// Case, spacing and dash style don't matter when matching titles.
function normalise(s: string): string {
  return s.toLowerCase().replace(/[‒-―-]/g, "-").replace(/\s+/g, " ").trim();
}

export interface PackageRequirementStatus {
  value: number | null;
  band: ProcurementBand | null;
  required: string[];
  // Required by the current band and already on the Procurement Checklist.
  present: string[];
  // Required by the current band but not on the checklist.
  missing: string[];
  // On the checklist for this package but not needed in the current band.
  noLongerRequired: string[];
  // Items were added for this package before and the current band now
  // needs some that aren't there: its value has moved band.
  bandChanged: boolean;
  // Best guess at the band the existing items were added for.
  previousBand: ProcurementBand | null;
}

export function packageRequirementStatus(t: PackageLike, items: ItemLike[]): PackageRequirementStatus {
  const value = packageValue(t);
  const band = value === null ? null : bandFor(value);
  const required = value === null ? [] : requirementsFor(value);
  const titles = new Set(items.filter((i) => i.phase === "PROCUREMENT").map((i) => normalise(i.title)));
  const has = (r: string) => titles.has(normalise(requirementItemTitle(t, r)));

  const existing = PROCUREMENT_REQUIREMENTS.map((r) => r.name).filter(has);
  const present = required.filter(has);
  const missing = required.filter((r) => !has(r));
  const noLongerRequired = existing.filter((r) => !required.includes(r));
  // The band whose full list is exactly what's there (nearest the current
  // one): what the existing items were added for.
  let previousBand: ProcurementBand | null = null;
  if (existing.length > 0 && missing.length > 0) {
    const idx = band ? PROCUREMENT_BANDS.indexOf(band) : 0;
    const fits = PROCUREMENT_BANDS.filter((b) => {
      if (b.id === band?.id) return false;
      const list = PROCUREMENT_REQUIREMENTS.filter((r) => r.bands.includes(b.id)).map((r) => r.name);
      return list.length === existing.length && list.every((r) => existing.includes(r));
    });
    fits.sort((a, b) => Math.abs(PROCUREMENT_BANDS.indexOf(a) - idx) - Math.abs(PROCUREMENT_BANDS.indexOf(b) - idx));
    previousBand = fits[0] ?? null;
  }
  const bandChanged = existing.length > 0 && missing.length > 0 && (previousBand !== null || noLongerRequired.length > 0);

  return { value, band, required, present, missing, noLongerRequired, bandChanged, previousBand };
}

// New PROCUREMENT checklist items for the package's missing requirements.
export function missingRequirementItems(t: PackageLike, items: ItemLike[]): Partial<ChecklistItemInput>[] {
  const { band, missing } = packageRequirementStatus(t, items);
  if (!band) return [];
  return missing.map((r) => ({
    phase: "PROCUREMENT" as const,
    title: requirementItemTitle(t, r),
    description: `Required for ${band.label} contracts (GVW procurement requirements chart) — tender package ${packagePrefix(t)}.`,
  }));
}
