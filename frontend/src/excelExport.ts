// Formatted Excel workbooks, for ExportCsvButton's "Excel" choice and the
// Reports page. An .xlsx file is a zip of small XML files, written here
// directly: the layout is always the same, so a spreadsheet library would
// only add to the download.

import { toPlainText } from "./richText";

export interface Sheet {
  title: string;
  columns: { header: string; key: string }[];
  rows: Record<string, unknown>[];
}

type Cell = { kind: "text"; value: string } | { kind: "number" | "money" | "date" | "percent"; value: number };

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONEY_HEADER = /amount|value|budget|cost|claimed|certified|paid|price|contingency|planned|actual|retention|\$/i;
const NOT_MONEY = /reading|limit|days|percent|date|ref/i; // "Reading Value", "Days Claimed"
const isMoney = (header: string) => MONEY_HEADER.test(header) && !NOT_MONEY.test(header);

// Excel counts days from the end of 1899.
const serial = (y: number, m: number, d: number) => Date.UTC(y, m, d) / 86_400_000 + 25_569;

// The panels hand over what they show on screen. Dates and money go in as
// real ones, so they sort and add up; anything doubtful stays as text.
export function toCell(value: unknown, header: string): Cell | null {
  if (value === null || value === undefined || value === "" || value === "—") return null;
  if (typeof value === "number") return Number.isFinite(value) ? { kind: isMoney(header) ? "money" : "number", value } : null;
  if (typeof value === "boolean") return { kind: "text", value: value ? "Yes" : "No" };
  const text = String(value).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:T[\d:.]+Z)?$/.exec(text);
  if (m) return { kind: "date", value: serial(Number(m[1]), Number(m[2]) - 1, Number(m[3])) };
  m = /^(\d{1,2}) ([A-Z][a-z]{2})[a-z]* (\d{4})$/.exec(text);
  if (m && MONTHS.includes(m[2].toLowerCase())) return { kind: "date", value: serial(Number(m[3]), MONTHS.indexOf(m[2].toLowerCase()), Number(m[1])) };
  if (/^-?\$-?[\d,]+(\.\d+)?$/.test(text)) return { kind: "money", value: Number(text.replace(/[$,]/g, "")) };
  if (/^-?\d+(\.\d+)?%$/.test(text)) return { kind: "percent", value: Number(text.slice(0, -1)) / 100 };
  // A leading zero is part of a reference number, not a quantity.
  if (/^-?(0|[1-9]\d{0,14})(\.\d+)?$/.test(text) && isMoney(header)) return { kind: "money", value: Number(text) };
  return { kind: "text", value: toPlainText(String(value)) };
}

const xml = (s: string) =>
  s
    // Characters XML can't hold at all would stop Excel opening the file.
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "")
    .replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, "")
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function columnName(i: number): string {
  let name = "";
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
  return name;
}

// The order of the cell formats in styles.xml below.
const STYLE = { title: 1, subtitle: 2, header: 3, text: 4, number: 5, money: 6, date: 7, percent: 8 };
const BANDED = 5; // the same five again, on a tint

const FIRST = 4; // the row the column headings are on

function sheetXml(sheet: Sheet, subtitle: string): string {
  const { columns } = sheet;
  const rows = sheet.rows.map((row) => columns.map((c) => toCell(row[c.key], c.header)));
  const widths = columns.map((c, i) => {
    const longest = rows.reduce((most, r) => {
      const cell = r[i];
      if (!cell) return most;
      return Math.max(most, cell.kind === "text" ? Math.max(...cell.value.split("\n").map((l) => l.length)) : 13);
    }, c.header.length + 3); // room for the filter arrow
    return Math.min(60, Math.max(10, longest + 2));
  });
  const text = (ref: string, value: string, style: number) => `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${xml(value.slice(0, 32_000))}</t></is></c>`;
  const last = columnName(columns.length - 1);
  const body = rows.map((cells, r) => {
    const at = FIRST + 1 + r;
    const band = r % 2 ? BANDED : 0;
    return `<row r="${at}">${cells
      .map((cell, i) => {
        const ref = columnName(i) + at;
        if (!cell) return `<c r="${ref}" s="${STYLE.text + band}"/>`;
        return cell.kind === "text" ? text(ref, cell.value, STYLE.text + band) : `<c r="${ref}" s="${STYLE[cell.kind] + band}"><v>${cell.value}</v></c>`;
      })
      .join("")}</row>`;
  });
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView showGridLines="0" workbookViewId="0"><pane ySplit="${FIRST}" topLeftCell="A${FIRST + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols>${widths
    .map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`)
    .join("")}</cols><sheetData><row r="1" ht="24" customHeight="1">${text("A1", sheet.title, STYLE.title)}</row><row r="2">${text("A2", subtitle, STYLE.subtitle)}</row><row r="${FIRST}" ht="21" customHeight="1">${columns
    .map((c, i) => text(columnName(i) + FIRST, c.header, STYLE.header))
    .join("")}</row>${body.join("")}</sheetData><autoFilter ref="A${FIRST}:${last}${FIRST + rows.length}"/><pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToHeight="0"/><headerFooter><oddFooter>&amp;LGoulburn Valley Water&amp;RPage &amp;P of &amp;N</oddFooter></headerFooter></worksheet>`;
}

const font = (size: number, extra = "") => `<font>${extra.startsWith("<b/>") ? "<b/>" : ""}<sz val="${size}"/>${extra.replace("<b/>", "") || '<color rgb="FF1E293B"/>'}<name val="Calibri"/><family val="2"/></font>`;
const format = (numFmt: number, fontId: number, fill: number, border: number, align: string) =>
  `<xf numFmtId="${numFmt}" fontId="${fontId}" fillId="${fill}" borderId="${border}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf>`;
const WRAP = '<alignment vertical="top" wrapText="1"/>';
const TOP = '<alignment vertical="top"/>';
const LEFT = '<alignment horizontal="left" vertical="top" indent="1"/>';
const body = (fill: number) => [format(0, 0, fill, 1, WRAP), format(0, 0, fill, 1, TOP), format(164, 0, fill, 1, TOP), format(165, 0, fill, 1, LEFT), format(9, 0, fill, 1, TOP)].join("");

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00;[Red]\\-&quot;$&quot;#,##0.00"/><numFmt numFmtId="165" formatCode="d\\ mmm\\ yyyy"/></numFmts><fonts count="4">${font(11)}${font(16, '<b/><color rgb="FF0B2545"/>')}${font(10, '<color rgb="FF64748B"/>')}${font(11, '<b/><color rgb="FFFFFFFF"/>')}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF12395B"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F6FA"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left/><right/><top/><bottom style="thin"><color rgb="FFDCE4EC"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="14"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>${format(0, 1, 0, 0, TOP)}${format(0, 2, 0, 0, TOP)}${format(0, 3, 2, 0, '<alignment vertical="center"/>')}${body(0)}${body(3)}</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

// Tab names: at most 31 characters, none of []:*?/\, and all different.
export function tabNames(titles: string[]): string[] {
  const used = new Set<string>();
  return titles.map((title) => {
    const base = title.replace(/[[\]:*?/\\]/g, " ").replace(/\s+/g, " ").replace(/^'+|'+$/g, "").trim() || "Sheet";
    let name = base.slice(0, 31).trim();
    for (let n = 2; used.has(name.toLowerCase()); n++) name = `${base.slice(0, 27).trim()} ${n}`;
    used.add(name.toLowerCase());
    return name;
  });
}

export async function buildWorkbook(sheets: Sheet[], context = ""): Promise<Uint8Array<ArrayBuffer>> {
  const { strToU8, zipSync } = await import("fflate");
  const today = new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric" });
  const names = tabNames(sheets.map((s) => s.title));
  const part = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  const files: Record<string, string> = {
    "[Content_Types].xml": `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${part}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${part}.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${part}.worksheet+xml"/>`).join("")}</Types>`,
    "_rels/.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    // Print_Titles: the headings again at the top of each printed page.
    "xl/workbook.xml": `${head}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${names.map((n, i) => `<sheet name="${xml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><definedNames>${sheets
      .map((s, i) => {
        const tab = `'${xml(names[i].replace(/'/g, "''"))}'`;
        return `<definedName name="_xlnm._FilterDatabase" localSheetId="${i}" hidden="1">${tab}!$A$${FIRST}:$${columnName(s.columns.length - 1)}$${FIRST + s.rows.length}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="${i}">${tab}!$${FIRST}:$${FIRST}</definedName>`;
      })
      .join("")}</definedNames></workbook>`,
    "xl/_rels/workbook.xml.rels": `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": STYLES,
  };
  sheets.forEach((s, i) => (files[`xl/worksheets/sheet${i + 1}.xml`] = sheetXml(s, [context, `Exported ${today}`].filter(Boolean).join(" · "))));
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)]))) as Uint8Array<ArrayBuffer>;
}

export async function downloadExcel(filename: string, sheets: Sheet[], context = "") {
  const data = await buildWorkbook(sheets, context);
  const { saveFile } = await import("./csvExport");
  saveFile(new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), `${filename}.xlsx`);
}
