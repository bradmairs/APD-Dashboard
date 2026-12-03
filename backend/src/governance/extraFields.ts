// The Project Workbook v7 fields added to existing registers in 3.2.
// Each route merges these into what it already saves.
type Kind = "text" | "date" | "int1to5" | "money" | "bool";

export const EXTRA_FIELDS: Record<string, Record<string, Kind>> = {
  risk: {
    impact: "text", existingControls: "text", targetLevel: "text", treatmentStrategy: "text", treatmentOwner: "text",
    reviewFrequency: "text", reportingRequired: "text", movement: "text", lastReviewedAt: "date",
  },
  stakeholder: {
    interest: "int1to5", influence: "int1to5", currentEngagement: "text", desiredEngagement: "text",
    engagementActions: "text", engagementOwner: "text",
  },
  variation: { contractId: "text", fundedFrom: "text", approvalReference: "text" },
  contract: {
    approvedBudget: "money", budgetApprovalRef: "text",
    securityType: "text", securityValue: "money", approvalDocRef: "text",
  },
  lesson: { ownerName: "text", dueDate: "date", periscopeRef: "text", pscReviewed: "bool", assetType: "text" },
};

// Fields present in the body, cleaned. Absent fields are left out so an
// edit that doesn't send them keeps what's there.
export function extraFields(kind: keyof typeof EXTRA_FIELDS, body: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [field, type] of Object.entries(EXTRA_FIELDS[kind])) {
    if (!(field in body) || body[field] === undefined) continue;
    const v = body[field];
    if (type === "text") out[field] = typeof v === "string" && v.trim() ? v.trim().slice(0, 5000) : null;
    else if (type === "date") {
      const d = typeof v === "string" && v ? new Date(v) : null;
      out[field] = d && !Number.isNaN(d.getTime()) ? d : null;
    } else if (type === "int1to5") {
      const n = v === null || v === "" ? NaN : Number(v);
      out[field] = Number.isInteger(n) && n >= 1 && n <= 5 ? n : null;
    } else if (type === "money") {
      const n = v === null || v === "" ? NaN : Number(v);
      out[field] = Number.isFinite(n) ? n : null;
    } else out[field] = v === true;
  }
  return out;
}
