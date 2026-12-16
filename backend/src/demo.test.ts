import { describe, expect, it } from "vitest";
import { demoProjects, LEGACY_SAMPLE_PROJECTS } from "./demo/projects";
import { demoPdf, demoPhotoPng } from "./demo/files";

const STATUSES = ["PLANNING", "DESIGN", "TENDER", "CONSTRUCTION", "PROJECT_COMPLETION", "DEFECTS_LIABILITY", "COMPLETE", "ON_HOLD", "CANCELLED"];

describe("demo data", () => {
  const specs = demoProjects(new Date("2026-12-16T00:00:00Z"));

  it("has a project in every status, with unique names", () => {
    expect(new Set(specs.map((s) => s.project.status))).toEqual(new Set(STATUSES));
    expect(new Set(specs.map((s) => s.project.name)).size).toBe(specs.length);
  });

  it("marks every project as demo data in its description", () => {
    for (const s of specs) expect(s.project.description).toMatch(/\(demo data\)\.$/);
  });

  it("covers the five older sample projects, so they're adopted not duplicated", () => {
    for (const legacy of LEGACY_SAMPLE_PROJECTS) {
      const spec = specs.find((s) => s.project.name === legacy.name);
      expect(spec, legacy.name).toBeTruthy();
      expect(spec!.project.description).toBe(legacy.description);
    }
  });

  it("makes real PNG and PDF files", () => {
    const png = demoPhotoPng(3);
    expect(png.subarray(1, 4).toString()).toBe("PNG");
    const pdf = demoPdf("Test (drawing)", ["Line one"]);
    expect(pdf.subarray(0, 8).toString()).toBe("%PDF-1.4");
    expect(pdf.toString("latin1")).toContain("Test \\(drawing\\)");
    expect(pdf.toString("latin1").trimEnd().endsWith("%%EOF")).toBe(true);
  });
});
