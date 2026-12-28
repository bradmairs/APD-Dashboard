import type { NextFunction, Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";
import { Kind, merge } from "./editMerge";
import { labelFor } from "./recycleBin";
import { canAccessSection } from "./sectionLocks";

// Two people editing the same record. A form sends what it saves plus `_was`:
// the values those fields had when it was opened. With that,
//   - a field this person didn't change is left alone, so it can't put back
//     an old value over someone else's change;
//   - a field both changed is a clash: the save stops (409) and the form asks
//     whose to keep, then saves again with `_clash` "mine" or "theirs".
// Without `_was` (a quick status change, another program) it saves as before.

function kindsOf(model: string): Record<string, Kind> {
  const fields = Prisma.dmmf.datamodel.models.find((m) => m.name === model)!.fields;
  return Object.fromEntries(
    fields
      .filter((f) => f.kind !== "object" && !["id", "createdAt", "updatedAt"].includes(f.name))
      .map((f) => [f.name, f.type === "DateTime" ? "date" : ["Int", "Float", "Decimal"].includes(f.type) ? "number" : "other"])
  );
}

// A link to another record (a contract, a contractor) reads as its name.
async function nameIds(model: string, clash: { field: string; theirs: unknown; mine: unknown }) {
  const link = Prisma.dmmf.datamodel.models.find((m) => m.name === model)!.fields.find((f) => f.relationFromFields?.[0] === clash.field);
  if (!link) return;
  const table = (prisma as unknown as Record<string, { findUnique(a: unknown): Promise<Record<string, unknown> | null> }>)[link.type[0].toLowerCase() + link.type.slice(1)];
  for (const side of ["theirs", "mine"] as const) {
    const row = typeof clash[side] === "string" && clash[side] ? await table.findUnique({ where: { id: clash[side] } }) : null;
    if (row) clash[side] = labelFor(row);
  }
}

// Goes in front of a register's router: PUT /<id> only.
export function mergeEdits(model: Prisma.ModelName) {
  const kinds = kindsOf(model);
  const table = (prisma as unknown as Record<string, { findUnique(a: unknown): Promise<Record<string, unknown> | null> }>)[
    model[0].toLowerCase() + model.slice(1)
  ];
  return async (req: Request, res: Response, next: NextFunction) => {
    const { _was: was, _clash: choice, ...body } = (req.body ?? {}) as Record<string, unknown>;
    if (req.method !== "PUT" || !was || typeof was !== "object") return next();
    req.body = body;
    const id = /^\/([^/]+)\/?$/.exec(req.path)?.[1];
    const now = id && (await table.findUnique({ where: { id } }));
    if (!now) return next(); // the route says it's gone
    const tender = model === "TenderPackage" ? now : model === "TenderLogEntry" ? await prisma.tenderPackage.findUnique({ where: { id: now.tenderPackageId as string }, select: { projectId: true } }) : null;
    if (tender && !(await canAccessSection(req, tender.projectId as string, "procurement"))) return next();
    const { save, clashes } = merge(body, was as Record<string, unknown>, now, kinds);
    if (clashes.length && choice !== "mine") {
      if (choice !== "theirs") {
        const last = await prisma.fieldChange.findFirst({
          where: { entityId: id, field: { in: clashes.map((c) => c.field) } },
          orderBy: { createdAt: "desc" },
          select: { userName: true },
        });
        for (const c of clashes) await nameIds(model, c);
        return res.status(409).json({ error: "Someone else changed this while you had it open.", clash: { by: last?.userName ?? null, fields: clashes } });
      }
      for (const c of clashes) delete save[c.field];
    }
    req.body = save;
    next();
  };
}
