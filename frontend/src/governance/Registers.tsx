import RegisterPanel, { fmtDate, StatusPill } from "./RegisterPanel";
import { useGovernance } from "./api";
import { Benefit, LandIssue, Option, QualityRequirement } from "./types";

// The registers from the Project Workbook v7 and the gateway workbook that
// the dashboard didn't have: Quality Plan, Land Dealings, Benefits.

const label = (options: Option[] | undefined, value: string) => options?.find((o) => o.value === value)?.label ?? value;

export function QualityPlanPanel({ projectId, readOnly }: { projectId: string; readOnly?: boolean }) {
  const { data, meta } = useGovernance(projectId);
  const opts = meta?.options.qualityStatus ?? [];
  const tone = (s: string) => (s === "REJECTED" ? "red" : s === "IN_PROGRESS" || s === "UNDER_REVIEW" ? "amber" : s === "NOT_STARTED" ? "slate" : "green");
  return (
    <RegisterPanel<QualityRequirement>
      projectId={projectId}
      path="quality"
      title="Quality Plan"
      intro="How each deliverable's quality is defined, checked and accepted. Log non-conformances in Safety/Quality/Environment below as Quality records."
      icon="check"
      noun="quality item"
      readOnly={readOnly}
      items={data?.qualityRequirements ?? []}
      fields={[
        { key: "deliverable", label: "Deliverable / work package", kind: "text", required: true, wide: true },
        { key: "reference", label: "QA ID", kind: "text" },
        { key: "requirementType", label: "Requirement type", kind: "suggest", options: meta?.options.requirementType ?? [] },
        { key: "acceptanceCriteria", label: "Acceptance criteria", kind: "textarea" },
        { key: "evidenceRequired", label: "Evidence required", kind: "textarea", placeholder: "e.g. Signed review checklist, ITP hold point sign-off" },
        { key: "consequence", label: "Consequence of non-conformance", kind: "textarea" },
        { key: "status", label: "Quality status", kind: "select", options: opts, required: true },
        { key: "ownerName", label: "Responsible owner", kind: "text" },
        { key: "reviewer", label: "Reviewer / approver", kind: "text" },
        { key: "comments", label: "Comments", kind: "textarea" },
      ]}
      primary={(q) => q.deliverable}
      secondary={(q) => [q.requirementType, q.ownerName && `Owner: ${q.ownerName}`, q.reviewer && `Reviewer: ${q.reviewer}`].filter(Boolean).join(" · ") || "No owner or reviewer yet"}
      badge={(q) => <StatusPill tone={tone(q.status)}>{label(opts, q.status)}</StatusPill>}
    />
  );
}

export function LandIssuesPanel({ projectId, readOnly }: { projectId: string; readOnly?: boolean }) {
  const { data, meta } = useGovernance(projectId);
  const opts = meta?.options.landStatus ?? [];
  const today = new Date().toISOString().slice(0, 10);
  return (
    <RegisterPanel<LandIssue>
      projectId={projectId}
      path="land"
      title="Land Dealings"
      intro="Landowner and property issues affecting the project, kept up to date until each is resolved."
      icon="pin"
      noun="land issue"
      readOnly={readOnly}
      items={data?.landIssues ?? []}
      fields={[
        { key: "landowner", label: "Landowner / stakeholder", kind: "text", required: true },
        { key: "propertyAddress", label: "Property address", kind: "text" },
        { key: "description", label: "Issue description", kind: "textarea", required: true },
        { key: "status", label: "Status", kind: "select", options: opts, required: true },
        { key: "dateIdentified", label: "Date identified", kind: "date" },
        { key: "targetResolutionDate", label: "Target resolution date", kind: "date" },
        { key: "comments", label: "Latest comments", kind: "textarea" },
      ]}
      primary={(l) => `${l.landowner}${l.propertyAddress ? ` · ${l.propertyAddress}` : ""}`}
      secondary={(l) => `${l.description.slice(0, 120)}${l.description.length > 120 ? "…" : ""} · Target ${fmtDate(l.targetResolutionDate)}`}
      badge={(l) =>
        l.status !== "RESOLVED" && l.targetResolutionDate && l.targetResolutionDate.slice(0, 10) < today ? (
          <StatusPill tone="red">Overdue</StatusPill>
        ) : (
          <StatusPill tone={l.status === "RESOLVED" ? "green" : l.status === "IN_PROGRESS" ? "amber" : "slate"}>{label(opts, l.status)}</StatusPill>
        )
      }
    />
  );
}

export function BenefitsPanel({ projectId, readOnly }: { projectId: string; readOnly?: boolean }) {
  const { data, meta } = useGovernance(projectId);
  const opts = meta?.options.benefitStatus ?? [];
  const tone = (s: string) => (s === "REALISED" || s === "ON_TRACK" ? "green" : s === "AT_RISK" ? "amber" : s === "NOT_REALISED" ? "red" : "slate");
  return (
    <RegisterPanel<Benefit>
      projectId={projectId}
      path="benefits"
      title="Benefits Realisation"
      intro="Benefits defined at Business Case (SMART) and traced to the original problem. At Close, record the metrics and keep tracking for the realisation timeframe."
      icon="target"
      noun="benefit"
      readOnly={readOnly}
      items={data?.benefits ?? []}
      fields={[
        { key: "description", label: "Benefit description (SMART)", kind: "textarea", required: true },
        { key: "reference", label: "Benefit ID", kind: "text" },
        { key: "status", label: "Status", kind: "select", options: opts, required: true },
        { key: "originalProblem", label: "Original problem / need (from the Business Case)", kind: "textarea" },
        { key: "metrics", label: "Metric(s) used to measure", kind: "textarea" },
        { key: "timeframe", label: "Realisation timeframe", kind: "text", placeholder: "e.g. 12 months post-completion" },
        { key: "ownerName", label: "Responsible owner", kind: "text" },
        { key: "comments", label: "Comments", kind: "textarea" },
      ]}
      primary={(b) => b.description}
      secondary={(b) => [b.metrics && `Measured by ${b.metrics}`, b.timeframe, b.ownerName && `Owner: ${b.ownerName}`].filter(Boolean).join(" · ") || "No metric or owner yet"}
      badge={(b) => <StatusPill tone={tone(b.status)}>{label(opts, b.status)}</StatusPill>}
    />
  );
}
