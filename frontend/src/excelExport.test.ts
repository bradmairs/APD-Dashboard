import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildWorkbook, tabNames, toCell } from "./excelExport";

describe("toCell", () => {
  it("turns dates, money and percentages into real ones", () => {
    expect(toCell("4 Mar 2026", "Due")).toEqual({ kind: "date", value: 46085 });
    expect(toCell("2026-03-04T00:00:00.000Z", "Due")).toEqual({ kind: "date", value: 46085 });
    expect(toCell("-$23,696.50", "Cost")).toEqual({ kind: "money", value: -23696.5 });
    expect(toCell("950000", "Contract Value")).toEqual({ kind: "money", value: 950000 });
    expect(toCell(40, "Percent Complete")).toEqual({ kind: "number", value: 40 });
    expect(toCell("40%", "Complete")).toEqual({ kind: "percent", value: 0.4 });
  });

  it("leaves anything else as it was", () => {
    expect(toCell("00123", "Contract Value")).toMatchObject({ kind: "text", value: "00123" });
    expect(toCell("20260304", "Reference")).toMatchObject({ kind: "text" });
    expect(toCell(7.2, "Reading Value")).toMatchObject({ kind: "number" });
    expect(toCell("**Bold** note", "Notes")).toMatchObject({ value: "Bold note" });
    expect(toCell("—", "Due")).toBeNull();
  });
});

describe("buildWorkbook", () => {
  it("writes each sheet with a heading, filter and escaped text", async () => {
    const files = unzipSync(await buildWorkbook([
      { title: "Risks", columns: [{ header: "Title", key: "t" }, { header: "Cost", key: "c" }], rows: [{ t: '=HYPERLINK("x") & <b>\u0001', c: "$5" }, { t: "Second", c: "" }] },
      { title: "Empty", columns: [{ header: "A", key: "a" }], rows: [] },
    ], "Pump station"));
    const sheet = strFromU8(files["xl/worksheets/sheet1.xml"]);
    // Text is never a formula.
    expect(sheet).toContain("=HYPERLINK(&quot;x&quot;) &amp; &lt;b&gt;</t>");
    expect(sheet).not.toContain("<f>");
    expect(sheet).toContain('<autoFilter ref="A4:B6"/>');
    expect(sheet).toContain("Pump station · Exported");
    expect(sheet).toContain("<v>5</v>");
    expect(strFromU8(files["xl/workbook.xml"])).toContain('<sheet name="Empty"');
  });

  it("gives tabs names Excel allows", () => {
    expect(tabNames(["Risks/Opportunities", "A very long register name that goes on and on", "a very long register name that goes on and off"])).toEqual([
      "Risks Opportunities", "A very long register name that", "a very long register name t 2",
    ]);
  });
});
