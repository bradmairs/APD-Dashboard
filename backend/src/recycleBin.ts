import fs from "fs";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { previewPath } from "./photoPreview";
import { attachmentFilePath, projectUploadDir, siteVisitPhotoFilePath, siteVisitPhotoUploadDir } from "./upload";

// The recycle bin. recycle() replaces a plain delete: it keeps a copy of the
// record, and of everything the database deletes along with it, for 30 days.
// restore() puts the same rows back with the same ids, so comments, links and
// files still match. Files stay on disk until the copy is purged.
//
// What goes with a record is read from the Prisma schema (onDelete), so a new
// model needs nothing here except a name in NOUNS.

export const KEEP_DAYS = 30;

type Row = Record<string, unknown>;
type Snapshot = {
  rows: Record<string, Row[]>;
  // Records that stay but lose their reference to it (onDelete: SetNull).
  links: { model: string; field: string; target: string; ids: string[] }[];
};
type Tx = Prisma.TransactionClient;
type Delegate = {
  findMany(a: unknown): Promise<Row[]>;
  findUnique(a: unknown): Promise<Row | null>;
  createMany(a: unknown): Promise<unknown>;
  updateMany(a: unknown): Promise<unknown>;
  delete(a: unknown): Promise<unknown>;
};

const models = Prisma.dmmf.datamodel.models;
const modelOf = (name: string) => models.find((m) => m.name.toLowerCase() === name.toLowerCase())!;
const table = (db: Tx, model: string) =>
  (db as unknown as Record<string, Delegate>)[model[0].toLowerCase() + model.slice(1)];

const NOUNS: Record<string, string> = {
  Project: "Project", Task: "Task", Milestone: "Milestone", CashFlowEntry: "Cash flow entry", SiteVisit: "Site visit",
  SiteVisitPhoto: "Site photo", Variation: "Variation", Risk: "Risk", ActionItem: "Action", Stakeholder: "Stakeholder",
  Permit: "Permit", LessonLearned: "Lesson learned", SqeRecord: "SQE record", EotClaim: "EOT claim", Delay: "Delay",
  ChecklistItem: "Checklist item", DefectItem: "Defect", PaymentClaim: "Payment claim", InsuranceWarranty: "Insurance or warranty",
  Rfi: "RFI", DocumentRecord: "Document", CommunityEnquiry: "Community enquiry", Subcontractor: "Subcontractor",
  ContractRecord: "Contract", MeetingMinutes: "Meeting minutes", Correspondence: "Correspondence", TrainingRecord: "Training record",
  PerformanceReview: "Performance review", ToolboxTalk: "Toolbox talk", EnvironmentalMonitoringRecord: "Environmental reading",
  SafetyInspection: "Safety inspection", TenderPackage: "Tender package", TenderSubmission: "Tender submission", TenderLogEntry: "Tender query or addendum", TenderPanelScore: "Panel scores",
  MonthlyReport: "Monthly report", ProjectNote: "Note", ProjectAmendment: "Amendment", Attachment: "File",
  ArchiveLink: "Archive link", TrimLink: "TRIM link", ToolSuggestion: "Tool suggestion", TaskTemplate: "Task template",
  Benefit: "Benefit", QualityRequirement: "Quality requirement", LandIssue: "Land issue",
};
export const nounFor = (model: string) => NOUNS[model] ?? model;

const LABEL_FIELDS = [
  "title", "taskActivity", "subject", "name", "originalName", "label", "companyName", "partyName", "company", "tendererName", "personName",
  "revieweeName", "claimNumber", "inspectionType", "topic", "parameter", "location", "deliverable", "landowner", "reference",
  "description",
];

export function labelFor(row: Row): string {
  for (const f of LABEL_FIELDS) {
    const v = row[f];
    if (typeof v === "string" && v.trim()) return v.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
  }
  for (const f of ["month", "reportingMonth", "meetingDate"]) {
    if (row[f] instanceof Date) {
      return (row[f] as Date).toLocaleDateString("en-AU", { month: "long", year: "numeric", timeZone: "UTC", ...(f === "meetingDate" ? { day: "numeric" } : {}) });
    }
  }
  return "Untitled";
}

// Every reference to a model from others: the field, and whether deleting
// takes the other record too or only clears its reference.
export function referencesTo(model: string) {
  return models.flatMap((m) =>
    m.fields
      .filter((f) => f.kind === "object" && f.type === model && f.relationFromFields?.length)
      .map((f) => ({ model: m.name, field: f.relationFromFields![0], cascades: f.relationOnDelete === "Cascade" }))
  );
}

async function snapshot(db: Tx, model: string, row: Row): Promise<Snapshot> {
  const rows: Snapshot["rows"] = { [model]: [row] };
  const links: Snapshot["links"] = [];
  const seen = new Set([row.id]);
  let level = [{ model, ids: [row.id as string] }];
  while (level.length) {
    const next: typeof level = [];
    for (const { model: parent, ids } of level) {
      for (const ref of referencesTo(parent)) {
        if (ref.cascades) {
          const found = (await table(db, ref.model).findMany({ where: { [ref.field]: { in: ids } } })).filter((r) => !seen.has(r.id));
          if (!found.length) continue;
          found.forEach((r) => seen.add(r.id));
          (rows[ref.model] ??= []).push(...found);
          next.push({ model: ref.model, ids: found.map((r) => r.id as string) });
        } else {
          for (const target of ids) {
            const found = await table(db, ref.model).findMany({ where: { [ref.field]: target }, select: { id: true } });
            if (found.length) links.push({ model: ref.model, field: ref.field, target, ids: found.map((r) => r.id as string) });
          }
        }
      }
    }
    level = next;
  }
  return { rows, links };
}

export async function recycle(name: string, id: string, by: { sub: string; name: string }) {
  const model = modelOf(name).name;
  await prisma.$transaction(
    async (db) => {
      const row = await table(db, model).findUnique({ where: { id } });
      if (!row) return; // someone else deleted it a moment ago
      const data = await snapshot(db, model, row);
      const projectId = model === "Project" ? id : await projectIdOf(db, model, row);
      const project = projectId ? await db.project.findUnique({ where: { id: projectId }, select: { name: true, isDemo: true } }) : null;
      await db.recycledItem.create({
        data: {
          model, recordId: id, label: labelFor(row), projectId, projectName: project?.name ?? null,
          isDemo: row.isDemo === true || project?.isDemo === true,
          data: JSON.parse(JSON.stringify(data)), deletedById: by.sub, deletedByName: by.name,
        },
      });
      await table(db, model).delete({ where: { id } });
    },
    { timeout: 60_000 }
  );
}

async function projectIdOf(db: Tx, model: string, row: Row): Promise<string | null> {
  if ("projectId" in row) return (row.projectId as string | null) ?? null;
  const parent = modelOf(model).fields.find((f) => f.relationOnDelete === "Cascade");
  if (!parent) return null;
  const up = await table(db, parent.type).findUnique({ where: { id: row[parent.relationFromFields![0]] } });
  return up ? projectIdOf(db, parent.type, up) : null;
}

// Parents before what belongs to them. The saved copy can't be relied on for
// this: the database keeps JSON keys in its own order.
export function parentsFirst(names: string[]): string[] {
  const out: string[] = [];
  const visit = (name: string, path: string[]) => {
    if (out.includes(name) || path.includes(name)) return;
    for (const f of modelOf(name).fields) {
      if (f.relationFromFields?.length && f.isRequired && f.type !== name && names.includes(f.type)) visit(f.type, [...path, name]);
    }
    out.push(name);
  };
  names.forEach((n) => visit(n, []));
  return out;
}

export class RestoreError extends Error {}

// Rows as saved in JSON, ready to insert: an empty Json column needs
// Prisma's own null.
function insertable(model: string, row: Row): Row {
  const json = modelOf(model).fields.filter((f) => f.type === "Json").map((f) => f.name);
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, v === null && json.includes(k) ? Prisma.DbNull : v]));
}

export async function restore(item: { id: string; model: string; data: Prisma.JsonValue }) {
  const { rows, links } = item.data as unknown as Snapshot;
  try {
    await prisma.$transaction(
      async (db) => {
        // Claimed first, so two people restoring at once can't both insert.
        const claimed = await db.recycledItem.deleteMany({ where: { id: item.id } });
        if (!claimed.count) throw new RestoreError("That has already been restored or removed.");
        const restored = new Set(Object.values(rows).flat().map((r) => r.id));
        const later: { model: string; id: unknown; field: string; value: unknown }[] = [];
        for (const model of parentsFirst(Object.keys(rows))) {
          for (const ref of modelOf(model).fields.filter((f) => f.relationFromFields?.length)) {
            const field = ref.relationFromFields![0];
            const wanted = [...new Set(rows[model].map((r) => r[field]).filter((v) => v && !restored.has(v)))];
            const there = new Set(
              wanted.length ? (await table(db, ref.type).findMany({ where: { id: { in: wanted } }, select: { id: true } })).map((r) => r.id) : []
            );
            for (const row of rows[model]) {
              const v = row[field];
              if (!v || there.has(v as string)) continue;
              const together = restored.has(v);
              // A parent restored alongside it goes in first (parentsFirst).
              if (together && ref.isRequired) continue;
              if (!together && (ref.isRequired || ref.relationOnDelete === "Cascade")) {
                throw new RestoreError(`The ${nounFor(ref.type).toLowerCase()} it belonged to has been deleted. Restore that first.`);
              }
              // Refers to something restored alongside it (set once both are
              // in), or to something that's gone for good (left empty).
              if (together) later.push({ model, id: row.id, field, value: v });
              row[field] = null;
            }
          }
          for (let i = 0; i < rows[model].length; i += 500) {
            await table(db, model).createMany({ data: rows[model].slice(i, i + 500).map((r) => insertable(model, r)) });
          }
        }
        for (const l of later) await table(db, l.model).updateMany({ where: { id: l.id }, data: { [l.field]: l.value } });
        for (const l of links) await table(db, l.model).updateMany({ where: { id: { in: l.ids }, [l.field]: null }, data: { [l.field]: l.target } });
      },
      { timeout: 60_000 }
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new RestoreError(`There's already a ${nounFor(item.model).toLowerCase()} in its place. Delete that one first if you want this one back.`);
    }
    throw err;
  }
}

// Removes the copy and its files for good.
export async function purge(items: { id: string; model: string; recordId: string; projectId: string | null; data: Prisma.JsonValue }[]) {
  for (const item of items) {
    const { count } = await prisma.recycledItem.deleteMany({ where: { id: item.id } });
    if (!count) continue; // restored in the meantime
    const { rows } = item.data as unknown as Snapshot;
    const visits = new Map((rows.SiteVisit ?? []).map((v) => [v.id, v.projectId as string]));
    for (const a of rows.Attachment ?? []) removePhoto(attachmentFilePath(a.projectId as string, a.storedFilename as string));
    for (const p of rows.SiteVisitPhoto ?? []) {
      const projectId = visits.get(p.siteVisitId) ?? item.projectId;
      if (projectId) removePhoto(siteVisitPhotoFilePath(projectId, p.siteVisitId as string, p.storedFilename as string));
    }
    for (const [visit, project] of visits) remove(siteVisitPhotoUploadDir(project, visit as string));
    if (item.model === "Project") {
      // Anything deleted from it earlier can't come back without it.
      await prisma.recycledItem.deleteMany({ where: { projectId: item.recordId } });
      remove(projectUploadDir(item.recordId));
    }
  }
}

const remove = (path: string) => fs.rm(path, { recursive: true, force: true }, () => {});
const removePhoto = (path: string) => [path, previewPath(path)].forEach(remove);

export async function purgeExpired(now = new Date()) {
  const before = new Date(now.getTime() - KEEP_DAYS * 86_400_000);
  // One at a time: a deleted project's copy can be large.
  for (;;) {
    const item = await prisma.recycledItem.findFirst({ where: { deletedAt: { lt: before } }, orderBy: { deletedAt: "asc" } });
    if (!item) return;
    await purge([item]);
  }
}
