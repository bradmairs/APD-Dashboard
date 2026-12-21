import "./asyncErrors";
import express from "express";
import type { AddressInfo } from "node:net";
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { describeError, errorHandler, UploadRejectedError } from "./asyncErrors";
import { findImpossibleDate, pickFields, PROJECT_FIELDS, TASK_FIELDS } from "./requestBody";
import { nextDueDate } from "./routes/tasks";

const known = (code: string) => new Prisma.PrismaClientKnownRequestError("x", { code, clientVersion: "5" });

describe("async route errors", () => {
  it("answer the request instead of ending the process", async () => {
    const app = express();
    app.get("/boom", async () => {
      await Promise.resolve();
      throw known("P2020");
    });
    app.get("/ok", (_req, res) => void res.json({ ok: true }));
    app.use(errorHandler);
    const server = app.listen(0);
    try {
      const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
      expect((await fetch(`${base}/boom`)).status).toBe(400);
      expect((await fetch(`${base}/ok`)).status).toBe(200);
    } finally {
      server.close();
    }
  });
});

describe("describeError", () => {
  it("explains what the user can fix", () => {
    expect(describeError(known("P2025"))?.status).toBe(404);
    expect(describeError(known("P2002"))?.status).toBe(409);
    expect(describeError(new UploadRejectedError("Images only"))).toEqual({ status: 400, message: "Images only" });
    expect(describeError(Object.assign(new Error("x"), { status: 413 }))?.status).toBe(413);
  });
  it("leaves the unexpected as a 500", () => {
    expect(describeError(new Error("secret detail"))).toBeNull();
    expect(describeError(null)).toBeNull();
  });
});

describe("pickFields", () => {
  it("drops nested writes and fields that aren't on the form", () => {
    const body = { name: "A", budget: null, createdBy: { update: { role: "ADMIN" } }, createdById: "x", description: { set: "y" } };
    expect(pickFields(body, PROJECT_FIELDS)).toEqual({ name: "A", budget: null });
    expect(pickFields({ title: "T", projectId: "other" }, TASK_FIELDS)).toEqual({ title: "T" });
    expect(pickFields("nope", TASK_FIELDS)).toEqual({});
  });
});

describe("findImpossibleDate", () => {
  it("catches mistyped years only", () => {
    expect(findImpossibleDate({ dueDate: "0202-01-01" })).toBe("0202");
    expect(findImpossibleDate({ dueDate: "+020266-01-01T00:00:00.000Z" })).toBe("+020266");
    expect(findImpossibleDate({ dueDate: "2026-01-01", ref: "0202-55", note: "since 0202-01-01 or so" })).toBeNull();
    expect(findImpossibleDate(undefined)).toBeNull();
  });
});

describe("nextDueDate", () => {
  const next = (d: string, r: "DAILY" | "WEEKLY" | "MONTHLY") => nextDueDate(new Date(d), r).toISOString().slice(0, 10);
  it("keeps monthly tasks in the next month", () => {
    expect(next("2026-01-31", "MONTHLY")).toBe("2026-02-28");
    expect(next("2026-12-15", "MONTHLY")).toBe("2027-01-15");
    expect(next("2026-12-31", "DAILY")).toBe("2027-01-01");
    expect(next("2026-12-28", "WEEKLY")).toBe("2027-01-04");
  });
});
