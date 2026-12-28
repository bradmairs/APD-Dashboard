import { randomUUID } from "crypto";
import { prisma } from "./prisma";
import { readCriteria, TenderCriterion } from "./tenderFields";

// What new tenders start from, set by an admin (5.14). Until then, these:
// starting points, not GVW rules. Kept in AppSetting.
const KEY = "tenderDefaults";

export interface TenderDefaults {
  // Allowed between going to market and award, for the "go to market by" date.
  marketToAwardMonths: number;
  criteria: TenderCriterion[];
}

const BUILT_IN: TenderDefaults = {
  marketToAwardMonths: 4,
  criteria: [
    { id: "price", name: "Price", weight: 40, fromPrice: true },
    { id: "experience", name: "Experience and past performance", weight: 20, fromPrice: false },
    { id: "methodology", name: "Methodology and program", weight: 20, fromPrice: false },
    { id: "safety", name: "Safety, quality and environment", weight: 10, fromPrice: false },
    { id: "local", name: "Local content and social benefits", weight: 10, fromPrice: false },
  ],
};

export async function tenderDefaults(): Promise<TenderDefaults> {
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  return { ...BUILT_IN, ...((row?.value as Partial<TenderDefaults> | undefined) ?? {}) };
}

export async function saveTenderDefaults(body: Record<string, unknown>, by: string): Promise<string | null> {
  const months = body.marketToAwardMonths;
  if (typeof months !== "number" || !Number.isInteger(months) || months < 1 || months > 24) return "Months from market to award must be a whole number from 1 to 24";
  const rows = Array.isArray(body.criteria) ? body.criteria.map((c) => (c && typeof c === "object" ? { ...c, id: (c as { id?: unknown }).id || randomUUID() } : c)) : body.criteria;
  const criteria = readCriteria(rows);
  if (typeof criteria === "string") return criteria;
  if (!criteria.length) return "Add at least one criterion";
  if (Math.abs(criteria.reduce((sum, c) => sum + c.weight, 0) - 100) > 0.001) return "The weightings must add up to 100%";
  const value = { marketToAwardMonths: months, criteria: criteria.map((c) => ({ ...c })) };
  await prisma.appSetting.upsert({ where: { key: KEY }, create: { key: KEY, value, updatedBy: by }, update: { value, updatedBy: by } });
  return null;
}
