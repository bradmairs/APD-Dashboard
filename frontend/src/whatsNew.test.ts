import { describe, expect, it } from "vitest";
import { compareVersions, NOTES, parseNotes } from "./components/WhatsNew";

describe("What's new history", () => {
  it("orders versions by number, not text", () => {
    expect(compareVersions("4.0.0", "3.10.0")).toBeGreaterThan(0);
    expect(compareVersions("3.1.1", "3.1.10")).toBeLessThan(0);
  });

  it("reads the markers and lead line", () => {
    const e = parseNotes("<!-- version: 9.1.0 -->\n<!-- label: Short -->\n<!-- date: 2026-12-01 -->\n# Title\n\n**Lead.**\n\nBody", "x");
    expect(e).toMatchObject({ version: "9.1.0", label: "Short", date: "2026-12-01", title: "Title", lead: "Lead." });
    expect(e.body).not.toContain("Lead.");
  });

  it("lists the current notes first, back to the first pop-up", () => {
    expect(NOTES.length).toBeGreaterThan(1);
    expect(NOTES[0].version).not.toBe("3.1.1");
    expect(NOTES[NOTES.length - 1].version).toBe("3.1.1");
  });
});
