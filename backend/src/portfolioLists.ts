import { Prisma } from "@prisma/client";

// The all-projects lists behind the dashboard (GET /api/risks and so on).
// They leave out long text and bookkeeping that only a project's own page
// shows, so the dashboard stays quick as projects and records build up.
// Keep in step with SlimOmitted in frontend/src/types.ts, whose types make
// using a left-out field on the dashboard a build error.
export const SLIM_OMITTED = [
  "notes",
  "updatedAt",
  "createdById",
  "raisedById",
  "reportedById",
  "loggedById",
  "addedById",
  "recordedById",
  "reviewedById",
  "monitoredById",
  "managedById",
  "impact",
  "existingControls",
  "targetLevel",
  "treatmentStrategy",
  "treatmentOwner",
  "reviewFrequency",
  "reportingRequired",
  "movement",
  "lastReviewedAt",
  "mitigation",
  "correctiveAction",
  "cause",
  "coverageDetails",
  "question",
  "response",
  "trimLinks",
  "trimLink",
  "resolution",
  "contactDetails",
  "summary",
  "findings",
  "comments",
  "description",
  "createdByName",
  "raisedByName",
  "reportedByName",
  "loggedByName",
  "addedByName",
  "recordedByName",
  "reviewedByName",
  "monitoredByName",
  "managedByName",
  "criteria",
  "panel",
  "recommendationReason",
  "awardApprovalRef",
];

// The Prisma `omit` for a model: whichever of those fields it has.
export function slim(model: Prisma.ModelName, keep: string[] = []): Record<string, true> {
  const fields = Prisma.dmmf.datamodel.models.find((m) => m.name === model)?.fields ?? [];
  return Object.fromEntries(
    fields.filter((f) => f.kind !== "object" && SLIM_OMITTED.includes(f.name) && !keep.includes(f.name)).map((f) => [f.name, true])
  );
}
