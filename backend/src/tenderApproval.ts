import { Request } from "express";
import { ApprovalRequest } from "@prisma/client";
import { prisma } from "./prisma";
import { money } from "./approvalLimits";
import { hiddenProjectIds } from "./sectionLocks";
import { TENDER_AWARD } from "./tenderFields";

// Approval to award a tender (5.14): the recommendation goes to someone under
// Approvals before it's awarded. It's for one tenderer at one price, so it
// stops counting when the recommendation changes or the price goes up. The
// approval limits are for variations and don't apply.

// What's put to the approver now, or why nothing can be.
export async function awardToApprove(packageId: string) {
  const pkg = await prisma.tenderPackage.findUnique({ where: { id: packageId }, include: { submissions: { where: { recommended: true } } } });
  if (!pkg) return null;
  const name = [pkg.packageNumber, pkg.title].filter(Boolean).join(" ");
  const [tender] = pkg.submissions;
  const problem =
    pkg.status === "AWARDED" ? "This tender has already been awarded"
    : pkg.status === "CANCELLED" ? "This tender was cancelled"
    : !tender ? "Recommend a tenderer first"
    : pkg.submissions.length > 1 ? "More than one tenderer is recommended. Choose one first"
    : tender.tenderPrice === null ? `Add ${tender.tendererName}'s price first`
    : undefined;
  return {
    projectId: pkg.projectId,
    label: `Tender award: ${name}${tender ? ` to ${tender.tendererName}` : ""}`,
    amount: tender?.tenderPrice ?? null,
    subjectId: tender?.id ?? null,
    // For the activity feed: who it's going to isn't public yet.
    quiet: `the award of tender package "${pkg.title}"`,
    problem,
  };
}

// The latest request for each package that wasn't withdrawn.
export async function awardApprovals(packageIds: string[]): Promise<Map<string, ApprovalRequest>> {
  const rows = await prisma.approvalRequest.findMany({
    where: { entityType: TENDER_AWARD, entityId: { in: packageIds }, status: { not: "CANCELLED" } },
    orderBy: { createdAt: "asc" },
  });
  return new Map(rows.map((r) => [r.entityId, r]));
}

// Why this award isn't covered by an approval, or null when it is.
export function awardNotApproved(
  latest: Pick<ApprovalRequest, "status" | "approverName" | "subjectId" | "amount"> | undefined,
  submissionId: string | null,
  value: number | null
): string | null {
  const other = " Or enter where the award was approved.";
  if (!latest) return `The award needs approval first: send it from Request approval.${other}`;
  if (latest.status === "PENDING") return `The award is waiting on ${latest.approverName}'s approval.${other}`;
  if (latest.status !== "APPROVED") return `${latest.approverName} didn't approve the award.${other}`;
  if (!submissionId || latest.subjectId !== submissionId) return `${latest.approverName} approved a different tenderer. Ask again for this one.${other}`;
  if (value === null || value > Number(latest.amount)) return `${latest.approverName} approved up to ${money(latest.amount)}. Ask again for a higher value.${other}`;
  return null;
}

// Nothing left to decide: takes it out of the approver's queue.
export const closeAwardRequests = (packageId: string) =>
  prisma.approvalRequest.updateMany({
    where: { entityType: TENDER_AWARD, entityId: packageId, status: "PENDING" },
    data: { status: "CANCELLED", decidedAt: new Date() },
  });

export const LOCKED_LABEL = "Tender award (unlock the project's Procurement section to see it)";

// Tender details stay behind the Procurement password: the people named on a
// request see that it's there, everyone else doesn't see it at all.
export async function hideLockedAwards<T extends ApprovalRequest>(req: Request, rows: T[]): Promise<T[]> {
  if (!rows.some((r) => r.entityType === TENDER_AWARD)) return rows;
  const hidden = await hiddenProjectIds(req, "procurement");
  return rows.flatMap((r) => {
    if (r.entityType !== TENDER_AWARD || !hidden.has(r.projectId)) return [r];
    if (r.approverId !== req.user!.sub && r.requestedById !== req.user!.sub) return [];
    return [{ ...r, entityLabel: LOCKED_LABEL, amount: null, note: null, decisionComment: null }];
  });
}
