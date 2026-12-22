import { prisma } from "./prisma";

// Approval limits: who may approve a variation of what value, set by an admin.
// Off until someone is given a limit. Kept in AppSetting as
// { people: [{ userId, limit }] }, where a null limit means any amount.
const KEY = "approvalLimits";

export interface Limit {
  id: string;
  name: string;
  limit: number | null;
}

// Savings count by their size: a -$80,000 change is as big as an $80,000 one.
export const covers = (limit: number | null, amount: unknown) => limit === null || Math.abs(Number(amount)) <= limit;

export const money = (amount: unknown) =>
  Number(amount).toLocaleString("en-AU", { style: "currency", currency: "AUD", maximumFractionDigits: 2, minimumFractionDigits: 0 });

// Smallest limit first, so the first who covers an amount is the right person
// to ask. People who've left, or can only view, drop out.
export async function approvalLimits(): Promise<Limit[]> {
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  const people = (row?.value as { people?: { userId: string; limit: number | null }[] } | undefined)?.people ?? [];
  if (!people.length) return [];
  const users = await prisma.user.findMany({
    where: { id: { in: people.map((p) => p.userId) }, active: true, role: { not: "VIEWER" } },
    select: { id: true, name: true },
  });
  return users
    .map((u) => ({ ...u, limit: people.find((p) => p.userId === u.id)!.limit }))
    .sort((a, b) => (a.limit ?? Infinity) - (b.limit ?? Infinity) || a.name.localeCompare(b.name));
}

export const limitsAreOn = async () => {
  const row = await prisma.appSetting.findUnique({ where: { key: KEY } });
  return !!(row?.value as { people?: unknown[] } | undefined)?.people?.length;
};

export async function saveApprovalLimits(people: unknown, by: string): Promise<string | null> {
  if (!Array.isArray(people) || people.length > 200) return "Send a list of people and limits";
  const clean: { userId: string; limit: number | null }[] = [];
  for (const p of people as { userId?: unknown; limit?: unknown }[]) {
    if (typeof p?.userId !== "string" || clean.some((c) => c.userId === p.userId)) return "Choose each person once";
    if (p.limit !== null && (typeof p.limit !== "number" || !(p.limit > 0) || p.limit > 1e12)) return "Each limit must be more than $0, or any amount";
    clean.push({ userId: p.userId, limit: p.limit });
  }
  const found = await prisma.user.count({ where: { id: { in: clean.map((c) => c.userId) }, active: true, role: { not: "VIEWER" } } });
  if (found !== clean.length) return "Choose active people who can edit";
  await prisma.appSetting.upsert({
    where: { key: KEY },
    create: { key: KEY, value: { people: clean }, updatedBy: by },
    update: { value: { people: clean }, updatedBy: by },
  });
  return null;
}

// Why this person can't approve a variation of this value, or null if they can.
export async function overLimit(userId: string, amount: unknown): Promise<string | null> {
  if (!(await limitsAreOn())) return null;
  const limits = await approvalLimits();
  const own = limits.find((l) => l.id === userId);
  if (own && covers(own.limit, amount)) return null;
  const who = limits.filter((l) => covers(l.limit, amount)).map((l) => l.name);
  return (
    (own ? `A variation of ${money(amount)} is above the ${money(own.limit)} approval limit. ` : `Approving a variation of ${money(amount)} needs an approval limit that covers it. `) +
    (who.length ? `It can be approved by ${who.join(", ")}.` : "Nobody's approval limit covers it: ask an admin to set one.")
  );
}
