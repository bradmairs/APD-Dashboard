import { prisma } from "./prisma";

// Site mode saves records on the phone and sends them later, maybe more than
// once when the signal drops before the answer arrives. Each one carries an id
// made on the phone, which becomes its id here, so sending it again finds the
// first copy instead of making a second.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

type Model = "siteVisit" | "defectItem" | "siteVisitPhoto" | "attachment";

export async function sentBefore(model: Model, id: unknown): Promise<{ id?: string; earlier?: Record<string, unknown>; error?: string }> {
  if (id === undefined) return {};
  if (typeof id !== "string" || !UUID.test(id)) return { error: "That id isn't valid" };
  const table = prisma[model] as unknown as { findUnique(q: { where: { id: string } }): Promise<Record<string, unknown> | null> };
  const earlier = await table.findUnique({ where: { id } });
  if (earlier) return { id, earlier };
  // Sent, then deleted by someone: don't bring it back.
  const deleted = await prisma.recycledItem.findFirst({ where: { recordId: id }, select: { recordId: true } });
  return deleted ? { id, earlier: { id, deleted: true } } : { id };
}
