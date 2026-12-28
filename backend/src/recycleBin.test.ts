import { describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import { parentsFirst } from "./recycleBin";

describe("restoring in order", () => {
  it("puts parents before what belongs to them, whatever order they were saved in", () => {
    expect(parentsFirst(["TenderPanelScore", "TenderSubmission", "TenderPackage"])).toEqual(["TenderPackage", "TenderSubmission", "TenderPanelScore"]);
  });
  it("holds for every kind of record at once", () => {
    const models = Prisma.dmmf.datamodel.models;
    const order = parentsFirst(models.map((m) => m.name).reverse());
    expect(order).toHaveLength(models.length);
    for (const m of models) {
      for (const f of m.fields) {
        if (f.relationFromFields?.length && f.isRequired && f.type !== m.name) expect(order.indexOf(f.type), `${f.type} before ${m.name}`).toBeLessThan(order.indexOf(m.name));
      }
    }
  });
});
