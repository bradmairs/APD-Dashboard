import { prisma } from "./prisma";

// Whose portal an RFI or defect is shared with. `value` is what the form
// sent; undefined means leave it alone. Only a contractor with a contract on
// the record's project can be chosen, though one already chosen may stay.
export async function sharedWith(projectId: string, value: unknown, current: string | null = null): Promise<{ contractorId?: string | null; error?: string }> {
  if (value === undefined) return {};
  if (value === null || value === "") return { contractorId: null };
  if (typeof value === "string" && value === current) return {};
  const found =
    typeof value === "string" && value.length <= 40 && !value.includes("\u0000")
      ? await prisma.contractorAccess.findFirst({ where: { contractorId: value, contract: { projectId }, contractor: { active: true } }, select: { id: true } })
      : null;
  return found ? { contractorId: value as string } : { error: "That contractor doesn't have a contract on this project in the contractor portal." };
}
