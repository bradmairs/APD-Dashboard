// Comparing three versions of a record's fields: as the form was opened, as
// it's being saved, and as it is now. See editClash.ts.

export type Clash = { field: string; label: string; theirs: unknown; mine: unknown };

export type Kind = "number" | "date" | "other";

// Whether two values mean the same: forms send "" for empty, "2026-01-31"
// for a stored date-time and "100.5" for a stored 100.50.
export function same(a: unknown, b: unknown, kind: Kind = "other"): boolean {
  const empty = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim());
  if (empty(a) || empty(b)) return empty(a) && empty(b);
  if (kind === "number") return Number(a) === Number(b);
  if (kind === "date") return new Date(a as string).getTime() === new Date(b as string).getTime();
  if (typeof a === "object" || typeof b === "object") return JSON.stringify(a) === JSON.stringify(b);
  return String(a).trim() === String(b).trim();
}

const labelOf = (field: string) => {
  const words = field.replace(/(Id|Name)$/, "").replace(/([A-Z])/g, " $1").toLowerCase();
  return words[0].toUpperCase() + words.slice(1);
};

export function merge(
  body: Record<string, unknown>,
  was: Record<string, unknown>,
  now: Record<string, unknown>,
  kinds: Record<string, Kind>
): { save: Record<string, unknown>; clashes: Clash[] } {
  const save = { ...body };
  const clashes: Clash[] = [];
  for (const [field, kind] of Object.entries(kinds)) {
    if (!(field in body) || !(field in was)) continue;
    if (same(now[field], was[field], kind) || same(now[field], body[field], kind)) continue;
    if (same(body[field], was[field], kind)) delete save[field];
    else clashes.push({ field, label: labelOf(field), theirs: now[field], mine: body[field] });
  }
  return { save, clashes };
}
