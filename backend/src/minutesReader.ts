// Reads meeting minutes — a Word document or a PDF — without AI: the
// meeting's details, its discussion, and the actions and decisions in it.
//
// mammoth turns a .docx into simple HTML, and minutesPdf.ts does the same
// for a PDF. That is cut into blocks (headings, paragraphs, bullets,
// tables), and each block is recognised by the words minutes normally use:
//
//   • Actions: any table with an action column and an owner (or due, or
//     status) column; bullets under a heading like "Actions" or "Next
//     steps"; and lines starting "Action:", wherever they are.
//   • Decisions: a "Decision" column, bullets under "Decisions", and lines
//     starting "Decision:" or "Agreed:".
//   • Details: "Date", "Venue", "Attendees", "Next meeting"… in a table or
//     as "Date: …" lines, and an attendees table.
//   • Notes: everything else that was discussed, as written.
//
// Ordinary sentences ("Sam will…") are not guessed at.

import path from "path";
import mammoth from "mammoth";
import { DateContext, normName, parseDueDate } from "./minutesActions";
import { pdfToHtml } from "./minutesPdf";

export interface ActionRow {
  action: string;
  owner: string;
  due: string;
  status: string;
}

export interface MeetingDetails {
  title: string | null;
  meetingDate: string | null; // YYYY-MM-DD
  meetingType: string | null;
  location: string | null;
  attendees: string | null;
  nextMeetingDate: string | null; // YYYY-MM-DD
  summary: string | null;
  notes: string | null;
}

export interface MinutesDocument {
  details: MeetingDetails;
  actions: ActionRow[];
  decisions: string[];
  people: Person[];
}

export interface Person {
  name: string;
  initials: string;
}

// ---- Files ---------------------------------------------------------------------

export function canReadMinutes(fileName: string): boolean {
  return [".docx", ".pdf"].includes(path.extname(fileName).toLowerCase());
}

// Asked for through minutesFiles.ts, which remembers the result.
export async function minutesHtml(buffer: Buffer, fileName: string, onPage?: (page: number, pages: number) => void): Promise<string> {
  if (path.extname(fileName).toLowerCase() === ".pdf") return pdfToHtml(buffer, onPage);
  // Pictures would only be turned into megabytes of text here.
  // (mammoth's types leave out its options.)
  const word = mammoth as unknown as {
    images: { imgElement: (f: () => Promise<{ src: string }>) => unknown };
    convertToHtml: (input: object, options: object) => Promise<{ value: string }>;
  };
  const skipPictures = { convertImage: word.images.imgElement(async () => ({ src: "" })) };
  return (await word.convertToHtml({ buffer }, skipPictures)).value;
}

// Typed text (a meeting's summary and notes) as the same simple HTML, so
// "Action: …" lines and "Actions" lists in it are found the same way.
export function typedHtml(text: string): string {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const plain = l.replace(/\*\*|__/g, "");
      const safe = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
      const bullet = /^(?:[-*•]|\d+[.)])\s+(.*)$/.exec(plain);
      if (bullet) return `<li>${safe(bullet[1])}</li>`;
      return /^(\*\*|__).+\1:?$/.test(l) ? `<h2>${safe(plain)}</h2>` : `<p>${safe(plain)}</p>`;
    })
    .join("\n");
}

// ---- HTML into blocks -------------------------------------------------------------

type Block =
  // `under` is a second line in the same paragraph or heading.
  | { type: "heading" | "text" | "bullet"; text: string; under?: boolean }
  | { type: "table"; rows: string[][] };

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

// A cell's text: paragraphs and line breaks become newlines, tags dropped.
function cellText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|li|h\d)>/gi, "\n")
      .replace(/<[^>]+>/g, "")
  )
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

interface Cell {
  text: string;
  across: number;
  down: number;
}

// Merged cells put back in place, so every row has the same columns: a cell
// merged downwards (one owner for three actions) counts for each row; one
// merged across is in its first column.
function gridOf(rows: Cell[][]): string[][] {
  const grid: string[][] = rows.map(() => []);
  rows.forEach((row, r) => {
    let c = 0;
    for (const cell of row) {
      while (grid[r][c] !== undefined) c++;
      for (let i = 0; i < Math.min(cell.down, rows.length - r); i++) {
        for (let j = 0; j < cell.across; j++) grid[r + i][c + j] = j === 0 ? cell.text : "";
      }
      c += cell.across;
    }
  });
  return grid.map((row) => Array.from(row, (c) => c ?? ""));
}

// Every table as rows of cell text, with where it is in the HTML. A table
// nested inside a cell is its own table, not more rows of the outer one.
function findTables(html: string): { rows: string[][]; start: number; end: number; depth: number }[] {
  const tables: { rows: string[][]; start: number; end: number; depth: number }[] = [];
  const tagRe = /<(\/?)(table|tr|td|th)\b([^>]*)>/gi;
  type Frame = { start: number; rows: Cell[][]; row: Cell[] | null; cellStart: number; cell: Cell | null };
  const stack: Frame[] = [];
  const span = (attributes: string, name: string) =>
    Math.min(50, Math.max(1, Number(new RegExp(`${name}="?(\\d+)`, "i").exec(attributes)?.[1] ?? 1)));
  let m: RegExpExecArray | null;
  while ((m = tagRe.exec(html))) {
    const closing = m[1] === "/";
    const tag = m[2].toLowerCase();
    const top = stack[stack.length - 1];
    if (tag === "table") {
      if (!closing) stack.push({ start: m.index, rows: [], row: null, cellStart: -1, cell: null });
      else if (top) {
        stack.pop();
        tables.push({ rows: gridOf(top.rows), start: top.start, end: tagRe.lastIndex, depth: stack.length });
      }
      continue;
    }
    if (!top) continue;
    if (tag === "tr") {
      if (!closing) top.row = [];
      else if (top.row) {
        top.rows.push(top.row);
        top.row = null;
      }
    } else if (!closing) {
      top.cellStart = tagRe.lastIndex;
      top.cell = { text: "", across: span(m[3], "colspan"), down: span(m[3], "rowspan") };
    } else if (top.row && top.cell && top.cellStart >= 0) {
      top.row.push({ ...top.cell, text: cellText(html.slice(top.cellStart, m.index)) });
      top.cellStart = -1;
    }
  }
  return tables;
}

export function parseTables(html: string): string[][][] {
  return findTables(html).map((t) => t.rows);
}

export function blocksOf(html: string): Block[] {
  const blocks: Block[] = [];
  const text = (part: string) => {
    const re = /<(h[1-6]|p|li)\b[^>]*>([\s\S]*?)(?=<\/\1>|<(?:p|li|ul|ol)\b)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(part))) {
      const lines = cellText(m[2]).split("\n").filter(Boolean);
      const tag = m[1].toLowerCase();
      // A paragraph all in bold, or numbered in capitals, is a heading someone typed.
      const bold = tag === "p" && /^\s*(?:<a[^>]*><\/a>)?<strong>[\s\S]*<\/strong>\s*:?\s*$/i.test(m[2]) && !/<\/strong>[\s\S]*\S[\s\S]*<strong>/i.test(m[2]);
      for (const [i, line] of lines.entries()) {
        const heading = tag[0] === "h" || (bold && line.length < 80);
        blocks.push({ type: heading ? "heading" : tag === "li" ? "bullet" : "text", text: line, ...(i > 0 ? { under: true } : {}) });
      }
    }
  };
  let from = 0;
  const all = findTables(html);
  for (const table of all.filter((t) => t.depth === 0).sort((a, b) => a.start - b.start)) {
    text(html.slice(from, table.start));
    blocks.push({ type: "table", rows: table.rows });
    for (const inner of all.filter((t) => t.depth > 0 && t.start > table.start && t.end < table.end)) {
      blocks.push({ type: "table", rows: inner.rows });
    }
    from = table.end;
  }
  text(html.slice(from));
  return blocks;
}

// ---- Action tables ------------------------------------------------------------------

const ACTION_HEADER =
  /^(?:(?:agreed|outstanding|open|key|new|follow[- ]?up|previous) )?(?:actions?|action items?|tasks?|activity|to[- ]?do|follow[- ]?up)(?: (?:required|items?|description|details?|arising|points?|to be taken|\/ ?tasks?))?$|^actions? \/ (?:decisions?|comments?|notes?|outcomes?)$/;
const DESCRIPTION_HEADER =
  /^(?:item description|description|details?|discussion|discussion points?|discussion items?|comments?|notes?|minutes?|topic|subject|issue|matter|agenda item|item|key points?)$/;
const OWNER_HEADER =
  /^(?:(?:action )?(?:owners?|officer)|responsible(?: (?:person|party|officer))?|person responsible|responsibility|resp|who|by who(?:m)?|assigned(?: to)?|assignee|allocated to|action(?:ed)? by|action(?:ee| party)|lead|pic|initials)$/;
const DUE_HEADER =
  /^(?:(?:action )?due(?: date| by)?|date due|by when|by|when|required by|complete by|target(?: date| completion)?|target completion date|deadline|timing|timeframe|completion(?: date)?|date required|date)$/;
const STATUS_HEADER = /^(?:status|state|progress|complete|completed|open ?\/ ?closed|closed)$/;
const DECISION_HEADER = /^(?:key )?(?:decisions?|decisions? made|resolutions?|agreed|outcomes?)$/;
const TYPE_HEADER = /^(?:type|category|item type|a ?\/ ?d(?: ?\/ ?i)?)$/;
// "Who / When", "Responsible & due date": the owner and the due date in one cell.
const OWNER_AND_DUE = /^(?:owner|who|by whom|responsible|resp|assigned(?: to)?|action by|lead)\s*(?:\/|&|and|,|-)\s*(?:due(?: date)?|by when|when|date|deadline|timing|target date)$/;

function normHeader(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ")
    .replace(/[:*#.]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Two names in one header or label, "Lead / responsibility": each on its own.
const partsOf = (name: string) => name.split(/\s*\/\s*|\s+(?:and|&)\s+/).map((p) => p.trim()).filter(Boolean);

// "Sam Lee", "SL", "Alex / Sam", "Contractor" — not a sentence.
export function looksLikeOwner(text: string): boolean {
  const parts = text.split(/[,;/&+\n]|\band\b/i).map((p) => p.replace(/\([^)]*\)/g, " ").trim()).filter(Boolean);
  return (
    parts.length > 0 &&
    parts.length <= 6 &&
    parts.every((p) => {
      const names = p.replace(/^the\s+/i, "").split(/\s+/);
      return names.length <= 4 && names.every((n) => /^[A-Z][\w.'’-]*$/.test(n)) && !NOT_AN_OWNER.test(names[0]);
    })
  );
}
const NOT_AN_OWNER =
  /^(?:need|needs|continue|agreed|agree|plan|due|subject|refer|further|intend|note|noted|proposed|required|nil|none|tbc|tba|n\/a|na|ongoing|asap|next|end|by|before|action|actions|decision|update|review|issue|send|provide|confirm|prepare|submit|follow|january|february|march|april|may|june|july|august|september|october|november|december|monday|tuesday|wednesday|thursday|friday|saturday|sunday|open|closed|complete|completed|done)$/i;

// What an Action column says when there's nothing to do.
const NO_ACTION = /^(?:noted?|info(?:rmation)?|nil|none|n\/?a|-|–)\.?$/i;

interface TableRead {
  actions: ActionRow[];
  decisions: string[];
}

// The actions and decisions in a table, or null when it isn't that kind.
function readActionTable(table: string[][]): TableRead | null {
  // "Date | …", "Location | …", "Status | Minutes / Actions" down the side:
  // the meeting's details, whatever words are in them.
  const labelled = table.filter((r) => r.length > 1 && r[0] && (labelOf(r[0]) || isOtherLabel(r[0]))).length;
  if (labelled >= 2 && labelled > table.length / 2) return null;
  for (let h = 0; h < Math.min(table.length, 4); h++) {
    const header = table[h].map(normHeader);
    const find = (re: RegExp, skip: number[] = []) => header.findIndex((c, i) => !skip.includes(i) && re.test(c));
    // The whole header first, then either half of "Lead / responsibility".
    const findPart = (re: RegExp, skip: number[] = []) => {
      const whole = find(re, skip);
      return whole >= 0 ? whole : header.findIndex((c, i) => !skip.includes(i) && partsOf(c).some((p) => re.test(p)));
    };
    const joint = find(OWNER_AND_DUE);
    let action = findPart(ACTION_HEADER);
    let owner = joint >= 0 ? joint : findPart(OWNER_HEADER, [action]);
    // "Timing / status" is both.
    const status = findPart(STATUS_HEADER, [action, owner]);
    const due = joint >= 0 ? -1 : findPart(DUE_HEADER, [action, owner]);
    const decision = find(DECISION_HEADER);
    const type = find(TYPE_HEADER);
    const body = table.slice(h + 1).filter((r) => r.some(Boolean));

    // "Item | Discussion | Action", where the last column only says who.
    const description = [
      /^(?:item description|description|details?)$/,
      /^(?:discussion|discussion points?|discussion items?|minutes?|comments?|notes?|key points?)$/,
      DESCRIPTION_HEADER,
    ]
      .map((re) => find(re, [owner]))
      .find((i) => i >= 0) ?? -1;
    let ownerRowsOnly = false;
    if (action >= 0 && owner < 0 && description >= 0) {
      const who = body.map((r) => r[action]).filter((c) => c && !NO_ACTION.test(c));
      if (who.length > 0 && who.filter(looksLikeOwner).length / who.length >= 0.7) {
        owner = action;
        action = description;
        ownerRowsOnly = true;
      }
    }
    // "Item | Discussion | Action by": only rows with someone named are actions.
    if (action < 0 && owner >= 0 && description >= 0) {
      ownerRowsOnly = /^(?:discussion|minutes?|comments?|notes?|key points?|topic|subject|matter|agenda item)/.test(header[description]);
      action = description;
    }
    const hasActions = action >= 0 && (owner >= 0 || due >= 0 || status >= 0);
    if (!hasActions && !(decision >= 0 && header.filter(Boolean).length >= 2)) continue;

    const read: TableRead = { actions: [], decisions: [] };
    for (const r of body) {
      const cell = (i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
      // The header again at the top of the next page.
      if (r.map(normHeader).join("|") === header.join("|")) continue;
      if (decision >= 0 && decision !== action && isWording(cell(decision))) read.decisions.push(oneLine(cell(decision)));
      if (!hasActions) continue;
      const text = cell(action);
      if (!isWording(text)) continue;
      const kind = cell(type).toLowerCase();
      if (/^d(?:ecision)?$/.test(kind)) {
        read.decisions.push(oneLine(text));
        continue;
      }
      if (/^(?:i|info|information|note|noted|n)$/.test(kind)) continue;
      let who = cell(owner);
      let when = cell(due);
      if (joint >= 0) ({ owner: who, due: when } = splitOwnerAndDue(who));
      if (ownerRowsOnly && (!who || !looksLikeOwner(who))) continue;
      // A row across the whole table is a heading within it.
      if (r.filter(Boolean).length === 1 && header.filter(Boolean).length > 2 && !r[action]?.includes(" ")) continue;
      let state = cell(status);
      if (/^(?:complete|completed|closed)$/.test(header[status] ?? "") && /^(?:y|yes|x|✓|✔|☒|☑)$/i.test(state)) state = "Closed";
      read.actions.push({ action: text, owner: who, due: when, status: state });
    }
    return read;
  }
  return null;
}

function splitOwnerAndDue(text: string): { owner: string; due: string } {
  const parts = text.split(/\n|\s+[–—-]\s+|,\s*|\s\/\s|\s\|\s/).map((p) => p.trim()).filter(Boolean);
  const isDue = (p: string) => /\d|^(?:tbc|tba|asap|ongoing|next meeting|end of)/i.test(p);
  return { owner: parts.filter((p) => !isDue(p)).join(", "), due: parts.filter(isDue).join(" ") };
}

// The action rows of every action table.
export function extractActionRows(html: string): ActionRow[] {
  return parseTables(html).flatMap((t) => readActionTable(t)?.actions ?? []);
}

// ---- Actions and decisions written as lines -------------------------------------------

const NUMBERING = /^(?:item\s+)?\(?\d+(?:\.\d+)*[.):]?\s+/i;
const ACTION_SECTION =
  /^(?:(?:new|agreed|outstanding|summary of|key|open|list of|meeting|review of|previous) )*(?:actions?|action items?|action list|action register|next steps|follow[- ]?ups?|follow[- ]?up actions|to[- ]?dos?)(?: (?:arising|required|items?|register|summary|list|log|and next steps|from (?:the |this |previous |last )*(?:meeting|minutes)))*$/;
// After an action register, "Next steps" sums up what's in it: only what
// says both who and when is taken as another action.
const RECAP_SECTION = /^(?:the )?(?:next steps|way forward)$/;
const DECISION_SECTION = /^(?:(?:key|agreed|summary of) )*(?:decisions?|resolutions?)(?: (?:made|reached|register|summary|log))*$/;
const ACTION_PREFIX = /^actions?(?:\s+item)?(?:\s*#?\d+(?:\.\d+)*)?\s*(?:\(([^)]{1,60})\)|(?:by|for|on)\s+([^:–—-]{1,60}?))?\s*(?::|\s[–—-])\s*(.+)$/is;
const DECISION_PREFIX = /^(?:decisions?|agreed|resolved|resolution)(?:\s*#?\d+(?:\.\d+)*)?\s*(?::|\s[–—-])\s*(.+)$/is;

function sectionName(text: string): string {
  return text
    .toLowerCase()
    .replace(NUMBERING, "")
    .replace(/[:*]+$/, "")
    .replace(/&/g, "and")
    .replace(/\s+/g, " ")
    .trim();
}

const oneLine = (text: string) => text.replace(/\s*\n\s*/g, " ").trim();
// Not "Nil", "-", a number or a single word.
const isWording = (text: string) =>
  text.length > 3 && /[a-z]/i.test(text) && !/^(?:nil|none|noted?|n\/?a|no (?:new |further )?(?:actions?|decisions?)|tbc|actions?|decisions?)\.?$/i.test(text.trim());

// One action written as a line: "Sam to send the programme by 5 Nov",
// "Issue the permit – Sam Lee – 5/11/2026", "Sam: issue the permit".
export function parseActionLine(line: string, context: DateContext = {}): ActionRow {
  let text = oneLine(line).replace(NUMBERING, "");
  let owner = "";
  let due = "";
  const prefix = ACTION_PREFIX.exec(text);
  if (prefix) {
    owner = (prefix[1] ?? prefix[2] ?? "").trim();
    text = prefix[3].trim();
  }
  const isDue = (t: string) => !!parseDueDate(t, context) || /^(?:due|by)\b/i.test(t) || /^(?:tbc|tba|asap|ongoing|next meeting)$/i.test(t);
  const cleanDue = (t: string) => t.replace(/^(?:due(?: date)?|by)\s*:?\s+(?:by\s+)?/i, "").trim();
  const take = (part: string): boolean => {
    const t = part.trim().replace(/[.;]$/, "").replace(/^owner:\s*/i, "");
    if (!due && isDue(t)) due = cleanDue(t);
    else if (!owner && looksLikeOwner(t)) owner = t;
    else return false;
    return true;
  };

  // "… (Sam Lee, 5 Nov)" or "… [SL]" at the end: all of it must be who and when.
  const bracket = /^(.*\S)\s*[([]([^()[\]]{1,60})[)\]]\.?$/.exec(text);
  if (bracket) {
    const before = { owner, due };
    if (bracket[2].split(/[,;]|\s[–—-]\s/).every(take)) text = bracket[1];
    else ({ owner, due } = before);
  }
  // "… – Sam Lee – 5 Nov"
  for (let i = 0; i < 2; i++) {
    const tail = /^(.*\S)(?:\s+[–—-]\s+|\s*\|\s*)([^–—|]{1,60})$/.exec(text);
    if (!tail || !take(tail[2])) break;
    text = tail[1];
  }
  // "Sam Lee – issue the permit", "Sam: issue the permit"
  if (!owner) {
    const lead = /^([^:–—]{2,50}?)(?:\s*:|\s+[–—-])\s+(\S.*)$/.exec(text);
    if (lead && looksLikeOwner(lead[1])) {
      owner = lead[1];
      text = lead[2];
    }
  }
  // "Sam and Alex to issue the permit"
  if (!owner) {
    const lead = /^((?:the\s+)?[A-Z][\w.'’-]*(?:(?:\s*[,/&]\s*|\s+and\s+|\s+)[A-Z][\w.'’-]*){0,5})\s+(?:to|will|shall)\s+(\S.*)$/.exec(text);
    if (lead && looksLikeOwner(lead[1])) {
      owner = lead[1].replace(/^the\s+/i, "");
      text = lead[2];
    }
  }
  if (!due) {
    const by = /^(.*\S)[\s,]+(?:due\s+)?(?:by|before|due|no later than)\s+((?:the\s+)?[\w/ .-]{2,30}?)\.?$/i.exec(text);
    if (by && (parseDueDate(by[2], context) || /^(?:the\s+)?next meeting$/i.test(by[2]))) {
      text = by[1];
      due = by[2].replace(/^the\s+/i, "");
    }
  }
  text = text.replace(/[,;\s–—-]+$/, "");
  return { action: text.charAt(0).toUpperCase() + text.slice(1), owner, due, status: "" };
}

// ---- Meeting details ---------------------------------------------------------------------

const LABELS: Record<"date" | "location" | "attendees" | "next" | "title" | "type" | "purpose", RegExp> = {
  date: /^(?:meeting )?(?:date|date of meeting|date held|held on|date (?:and|\/) time)$/,
  location: /^(?:meeting )?(?:location|venue|place|where|format|platform|held (?:at|via|on))$/,
  attendees: /^(?:attendees?|attendance|present|in attendance|participants|those present|attended by)$/,
  next: /^(?:(?:date of )?(?:the )?next meeting(?: date)?)$/,
  title: /^(?:subject|meeting|meeting (?:title|name|subject)|title)$/,
  type: /^(?:meeting type|type of meeting)$/,
  purpose: /^(?:(?:meeting )?(?:purpose|objectives?|aim)|purpose of (?:the )?meeting)$/,
};
type Label = keyof typeof LABELS;

// Lines that are about the document, not the discussion.
const OTHER_LABELS = /^(?:time|(?:recording )?start(?: time)?|finish(?: time)?|end time|duration|project(?: name| no| number)?|contract(?: no| number)?|client|chair(?:person|ed by)?|facilitator|minutes? (?:taken )?by|minute taker|recorded by|prepared by|author|apolog(?:y|ies)|absent|distribution|cc|copies to|invitees|reference|ref|doc(?:ument)? no|revision|organiser|status|not attending|not present|did not attend|unavailable|unable to attend|non[- ]attendees)$/;

const labelOf = (text: string): Label | null => {
  const name = sectionName(text);
  const labels = Object.keys(LABELS) as Label[];
  return (
    labels.find((k) => LABELS[k].test(name)) ??
    (name.length < 40 ? labels.find((k) => partsOf(name).some((p) => LABELS[k].test(p))) : undefined) ??
    null
  );
};
const isOtherLabel = (text: string) => {
  const name = sectionName(text);
  return OTHER_LABELS.test(name) || (name.length < 40 && partsOf(name).length > 0 && partsOf(name).every((p) => OTHER_LABELS.test(p)));
};

const MEETING_TYPES: [RegExp, string][] = [
  [/kick[- ]?off|start[- ]?up|inception/i, "Project Kick-off / Start-up Meeting"],
  [/\bpcg\b|project control group/i, "Project Control Group (PCG)"],
  [/steering (?:committee|group)/i, "Steering Committee"],
  [/safety in design|\bsid\b/i, "Safety in Design Workshop"],
  [/value (?:engineering|management)/i, "Value Engineering Workshop"],
  [/risk workshop/i, "Risk Workshop"],
  [/design workshop/i, "Design Workshop"],
  [/design (?:review|meeting)/i, "Design Review"],
  [/pre[- ]?start/i, "Pre-start Meeting"],
  [/progress (?:meeting|review|minutes)/i, "Progress Meeting"],
  [/site meeting/i, "Site Meeting"],
  [/commissioning/i, "Commissioning Meeting"],
  [/hand[- ]?over/i, "Handover Meeting"],
  [/close[- ]?out|lessons learn/i, "Close-out / Lessons Learned Meeting"],
  [/community (?:meeting|consultation|information)/i, "Community Meeting"],
  [/stakeholder/i, "Stakeholder Meeting"],
  [/contractor(?:'s|s)? meeting/i, "Contractor Meeting"],
  [/client meeting/i, "Client Meeting"],
  [/(?:internal|team) meeting/i, "Internal Team Meeting"],
  [/workshop/i, "Workshop"],
];

const iso = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

// The first date in a line such as "Wed 4 November 2026, 10:00am".
function dateIn(text: string, context: DateContext = {}): Date | null {
  const t = oneLine(text);
  const whole = parseDueDate(t, context);
  if (whole) return whole;
  const re = /\d{4}-\d{1,2}-\d{1,2}|\d{1,2}\s*[/.-]\s*\d{1,2}\s*[/.-]\s*(?:\d{4}|\d{2})|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?[A-Za-z]{3,9}\.?,?\s+\d{4}|[A-Za-z]{3,9}\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}/g;
  for (const m of t.match(re) ?? []) {
    const date = parseDueDate(m, context);
    if (date) return date;
  }
  if (context.meetingDate) {
    for (const m of t.match(/\d{1,2}(?:st|nd|rd|th)?\s+[A-Za-z]{3,9}/g) ?? []) {
      const date = parseDueDate(m, context);
      if (date) return date;
    }
  }
  return null;
}

const initialsOf = (name: string) => normName(name).split(" ").filter(Boolean).map((t) => t[0]).join("").toUpperCase();

// "Sam Lee (SL)", "Sam Lee – Contractor", "Sam Lee, Alex Turner"
function peopleIn(text: string): Person[] {
  // Commas separate people, but not inside brackets: "Sam Lee (PM, GVW)".
  return text
    .split(/\n|;|,(?![^(]*\))|\s\/\s/)
    .map((p) => p.trim())
    .filter((p) => p && /[a-z]/i.test(p))
    .map((p) => {
      const bracket = /\(([A-Z]{2,4})\)/.exec(p)?.[1];
      const name = p.replace(/\([^)]*\)/g, " ").replace(/\s+[–—-]\s+.*$/, "").replace(/\s+/g, " ").trim();
      return { name, initials: bracket && bracket === initialsOf(name) ? bracket : initialsOf(name) };
    })
    // A sentence about the attendance isn't someone who was there.
    .filter((p) => p.name && p.name.split(" ").length <= 6 && !/[a-z]{3,}\.$/.test(p.name) && /^[^a-z]/.test(p.name))
    .filter((p) => (p.name.match(/(?:^|\s)(?!(?:de|der|den|van|von|la|le|di|da|bin|al)\s)[a-z]+/g) ?? []).length < 2);
}

// A table of who was there: a Name column and something else about them.
function readAttendeesTable(rows: string[][], underAttendees: boolean): Person[] | null {
  const h = rows.findIndex((r) => r.some((c) => /^(?:full )?(?:names?|attendees?|present|participants?)$/.test(normHeader(c))));
  if (h < 0 || h > 1) return null;
  const header = rows[h].map(normHeader);
  const isName = (c: string) => /^(?:full )?(?:names?|attendees?|present|participants?)$/.test(c);
  const name = header.findIndex(isName);
  // "Name | Name | Name": the names run across.
  const alsoNames = header.flatMap((c, i) => (i > name && c === header[name] ? [i] : []));
  const about = /^(?:role|position|title|organi[sz]ation|company|initials?|representing|email|phone|contact|attendance|attended|present|apolog(?:y|ies)|status|signature)$/;
  if (!underAttendees && !alsoNames.length && !header.some((c, i) => i !== name && about.test(c))) return null;
  const initials = header.findIndex((c) => /^initials?$/.test(c));
  const attended = header.findIndex((c, i) => i !== name && /^(?:attendance|attended|present|apolog(?:y|ies)|status)$/.test(c));
  const apologyColumn = /^apolog/.test(header[attended] ?? "");
  return rows
    .slice(h + 1)
    .filter((r) => {
      const there = (r[attended] ?? "").trim();
      if (attended < 0) return true;
      return apologyColumn ? !there || /^(?:n|no)$/i.test(there) : !/^(?:apolog|absent|no\b|n$|x$|✗|a$)/i.test(there);
    })
    .flatMap((r) =>
      [name, ...alsoNames].flatMap((i) =>
        peopleIn(r[i] ?? "").map((p) => ({ ...p, initials: (r[initials] ?? "").trim().toUpperCase() || p.initials }))
      )
    );
}

// ---- The whole document --------------------------------------------------------------------

const SUMMARY_SECTION = /^(?:executive |meeting )?(?:summary|overview|purpose(?: of (?:the )?meeting)?|objectives?)$/;
const APOLOGIES = /^(?:apolog(?:y|ies)|absent|not attending|not present|unavailable|distribution|cc|copies to|invitees)(?: (?:list|and absent))?$/;
const MEETING_WORD = /\b(?:meeting|workshop|review|pcg|committee|minutes)\b/i;
const PLAIN_HEADING = /^(?:meeting )?(?:minutes|agenda|meeting minutes|minutes of (?:the )?meeting|discussion|discussion items|meeting details|details|general)$/;
const MAX_TEXT = 20_000;

export function readMinutes(html: string, fileName = "", known: DateContext = {}): MinutesDocument {
  const blocks = blocksOf(html);
  const found: Partial<Record<Label, string>> = {};
  // Headings and lines at the top: the title is among them, but so can be
  // the organisation's name.
  const top: string[] = [];
  let people: Person[] = [];
  const attendeeText: string[] = [];
  const actionRows: ActionRow[] = [];
  const lines: string[] = [];
  const decisions: string[] = [];
  const summary: string[] = [];
  const topics: string[] = [];
  const notes: string[] = [];
  // Details with no field of their own ("Planned works: 10-12 November").
  const extras: string[] = [];
  let subtitle: string | null = null;

  const set = (label: Label, value: string) => {
    if (!value.trim()) return;
    if (label === "attendees") {
      attendeeText.push(value);
      people.push(...peopleIn(value));
    } else found[label] ??= oneLine(value);
  };

  // A line anywhere that says it is an action or a decision.
  const flagged = (text: string): boolean => {
    const plain = text.replace(NUMBERING, "");
    const decision = DECISION_PREFIX.exec(plain);
    if (decision && isWording(decision[1])) {
      decisions.push(oneLine(decision[1]));
      return true;
    }
    if (ACTION_PREFIX.test(plain) && isWording(ACTION_PREFIX.exec(plain)![3])) {
      lines.push(plain);
      return true;
    }
    return false;
  };

  type Section = "actions" | "decisions" | "attendees" | "next" | "summary" | "skip" | "notes" | "label";
  let section: Section = "notes";
  let label: Label | null = null;
  let headingWaiting: string | null = null; // printed only if something follows it
  let inRecap = false;
  let started = false; // past the title and details at the top
  const note = (line: string) => {
    if (headingWaiting) {
      if (notes.length) notes.push("");
      notes.push(`**${headingWaiting}**`);
      if (!RECAP_SECTION.test(sectionName(headingWaiting))) topics.push(headingWaiting);
      headingWaiting = null;
    }
    notes.push(line);
  };

  for (const block of blocks) {
    if (block.type === "table") {
      const read = readActionTable(block.rows);
      if (read) {
        started = true;
        actionRows.push(...read.actions);
        decisions.push(...read.decisions);
        // An "Item | Discussion | Action by" table is also the discussion.
        const discussion = discussionOf(block.rows);
        discussion.forEach((d) => note(d));
        continue;
      }
      const attendees = readAttendeesTable(block.rows, section === "attendees");
      if (attendees) {
        if (section !== "skip") people.push(...attendees);
        continue;
      }
      // "Date | 4 November" pairs, one or two to a row.
      let pairs = 0;
      const rest: string[][] = [];
      let above: string[] | null = null; // a row of labels, its values in the next
      for (const row of block.rows) {
        const cells = row.filter(Boolean);
        if (above) {
          above.forEach((name, i) => {
            const which = labelOf(name);
            if (which && row[i]) set(which, row[i]);
          });
          above = null;
          continue;
        }
        if (cells.length >= 2 && cells.every((c) => labelOf(c) || isOtherLabel(c))) {
          above = row;
          pairs++;
          continue;
        }
        let used = false;
        const others: string[] = [];
        for (let i = 0; i < row.length; i++) {
          const name = labelOf(row[i]);
          const other = isOtherLabel(row[i]);
          if (!name && !other) {
            const value = row[i + 1] ?? "";
            const label = i % 2 === 0 && row.length % 2 === 0 && /^[A-Z][A-Za-z /&-]{2,39}:?$/.test(row[i]);
            if (label && isWording(value) && !labelOf(value) && !isOtherLabel(value)) {
              others.push(`**${row[i].replace(/:$/, "")}:** ${oneLine(value)}`);
            }
            continue;
          }
          const value = row.slice(i + 1).find(Boolean) ?? "";
          if (name && labelOf(value) === null) set(name, value);
          used = true;
          pairs++;
        }
        // "Date: 4 November" all in one cell.
        for (const cell of row) for (const l of cell.split("\n")) used = labelled(l, !started) || used;
        if (!used) rest.push(row);
        else if (row.length >= 4) extras.push(...others);
      }
      if (pairs > 0 && !started) continue;
      started = true;
      for (const row of rest) {
        const cells = row.filter(Boolean);
        if (cells.length === 0) continue;
        for (const l of cells.flatMap((c) => c.split("\n"))) flagged(l);
        if (section === "notes") note(`- ${cells.map(oneLine).join(" – ")}`);
      }
      continue;
    }

    const name = sectionName(block.text);
    if (block.type === "heading") inRecap = false;
    const recap = RECAP_SECTION.test(name) && actionRows.length > 0;
    const known =
      recap ? null
      : ACTION_SECTION.test(name) ? "actions"
      : DECISION_SECTION.test(name) ? "decisions"
      : LABELS.attendees.test(name) || (block.type === "heading" && /^(?:meeting )?(?:attendees|attendance|participants|present)\b/.test(name)) ? "attendees"
      : LABELS.next.test(name) ? "next"
      : SUMMARY_SECTION.test(name) ? "summary"
      : APOLOGIES.test(name) ? "skip"
      : null;
    if (known && (block.type !== "bullet" || block.text.endsWith(":"))) {
      section = known;
      headingWaiting = null;
      if (known !== "attendees" && known !== "skip") started = true;
      continue;
    }
    if (block.type === "heading" || (recap && block.type === "text")) {
      inRecap = recap;
      // The document's title: the first heading, unless it's only "Minutes".
      const atTop = !started && notes.length === 0 && Object.keys(found).length === 0 && !attendeeText.length;
      if (atTop && block.under && top.length === 1 && !subtitle && !MEETING_WORD.test(name) && /[a-z]/.test(top[0])) {
        subtitle = block.text;
        continue;
      }
      if (atTop && (top.length === 0 || (/^[^a-z]*$/.test(top[top.length - 1]) && top.length < 4) || MEETING_WORD.test(name))) {
        if (!PLAIN_HEADING.test(name) && !labelled(block.text, true)) top.push(block.text);
        section = "notes";
        continue;
      }
      section = "notes";
      headingWaiting = PLAIN_HEADING.test(name) ? null : block.text.replace(NUMBERING, "").replace(/:$/, "");
      if (!PLAIN_HEADING.test(name)) started = true;
      continue;
    }
    // A label on its own line, its value on the next.
    if (section === "label" && label) {
      set(label, block.text);
      section = "notes";
      label = null;
      continue;
    }
    if (block.type === "text" && !block.text.includes(" ") && labelOf(block.text) && !started) {
      label = labelOf(block.text);
      section = "label";
      continue;
    }
    if (labelled(block.text, !started || section === "attendees" || section === "skip")) continue;
    if (flagged(block.text)) {
      if (section === "notes") started = true;
      continue;
    }

    if (inRecap && section === "notes") {
      const line = parseActionLine(block.text, known2());
      if (line.owner && line.due && isWording(line.action)) {
        lines.push(block.text);
        continue;
      }
    }
    if (section === "actions") {
      const line = parseActionLine(block.text, known2());
      // Under "Actions", a bullet is an action; a sentence only when it says who or when.
      if (isWording(line.action) && /\s/.test(line.action) && (block.type === "bullet" || line.owner || line.due)) {
        lines.push(block.text);
      } else if (block.text.split(" ").length > 5) {
        // A sentence there that isn't an action is still part of the minutes.
        note(block.text);
      }
    } else if (section === "decisions") {
      if (isWording(block.text) && /\s/.test(block.text)) decisions.push(oneLine(block.text));
    } else if (section === "attendees") {
      set("attendees", block.text);
    } else if (section === "next") {
      found.next ??= block.text;
    } else if (section === "summary") {
      summary.push(block.type === "bullet" ? `- ${block.text}` : block.text);
    } else if (section === "notes") {
      // The first line of a document without headings is its title.
      if (!started && !top.length && !found.title && block.type === "text" && notes.length === 0 && block.text.length < 100 && !/[.!?]$/.test(block.text)) {
        if (!PLAIN_HEADING.test(name)) top.push(block.text);
        continue;
      }
      // The rest of a title typed over two lines.
      if (!started && !subtitle && block.under && notes.length === 0 && top.length === 1 && block.text.length < 100) {
        subtitle = block.text;
        continue;
      }
      started = true;
      note(block.type === "bullet" ? `- ${block.text}` : block.text);
    }
  }

  // "Date: 4 November 2026" lines. Only labels at the top of the document
  // (or "Next meeting", which comes last) are about the meeting.
  function labelled(text: string, atTop: boolean): boolean {
    const m = /^([A-Za-z][A-Za-z /&]{1,28}?)\s*(?::|\s[–—-]\s|\t)\s*(.+)$/s.exec(text.replace(NUMBERING, ""));
    if (!m) return false;
    const which = labelOf(m[1]);
    if (which && (atTop || which === "next" || which === "attendees")) {
      set(which, m[2]);
      return true;
    }
    return atTop && isOtherLabel(m[1]);
  }

  function known2(): DateContext {
    return { meetingDate: known.meetingDate ?? meetingDate(), nextMeetingDate: known.nextMeetingDate };
  }
  function meetingDate(): Date | null {
    return (found.date ? dateIn(found.date) : null) ?? top.map((t) => dateIn(t)).find(Boolean) ?? dateIn(path.parse(fileName).name.replace(/_/g, " "));
  }

  const date = meetingDate();
  const next = found.next ? dateIn(found.next, { meetingDate: date ?? known.meetingDate }) : null;
  const context: DateContext = {
    meetingDate: known.meetingDate ?? date,
    nextMeetingDate: known.nextMeetingDate ?? next,
  };

  // One of each person, by name.
  people = [...new Map(people.map((p) => [normName(p.name) || p.name, p])).values()];

  // The same action in the table and again in a list is one action.
  const actions: ActionRow[] = [];
  const seen = new Set<string>();
  for (const row of [...actionRows, ...lines.map((l) => parseActionLine(l, context))]) {
    const key = `${oneLine(row.action).toLowerCase()}|${row.owner.toLowerCase()}`;
    if (!isWording(row.action) || seen.has(key)) continue;
    seen.add(key);
    actions.push(row);
  }
  const uniqueDecisions = [...new Map(decisions.map((d) => [d.toLowerCase(), d])).values()];

  const headline = found.title ?? top.find((t) => MEETING_WORD.test(t)) ?? (subtitle ? `${top[0]}: ${subtitle}` : top[0]);
  const covered = outline(topics);
  const title = headline?.replace(/^(?:meeting )?minutes(?: of (?:the )?(?:meeting)?)?\s*[:–—-]\s*/i, "").trim() || null;
  const typeText = [found.type, title, path.parse(fileName).name.replace(/[_-]/g, " ")].filter(Boolean) as string[];
  const meetingType =
    typeText.map((t) => MEETING_TYPES.find(([re]) => re.test(t))?.[1]).find(Boolean) ?? found.type ?? null;

  return {
    details: {
      title: title && title.length <= 200 ? title : null,
      meetingDate: iso(date),
      meetingType,
      location: found.location?.slice(0, 200) ?? null,
      attendees: people.length ? people.map((p) => p.name).join(", ").slice(0, 5000) : null,
      nextMeetingDate: iso(next),
      summary: (summary.join("\n") || [found.purpose, covered].filter(Boolean).join("\n\n")).slice(0, MAX_TEXT) || null,
      notes: [...extras, ...(extras.length && notes.length ? [""] : []), ...notes].join("\n").trim().slice(0, MAX_TEXT) || null,
    },
    actions,
    decisions: uniqueDecisions,
    people,
  };
}

// The discussion in an "Item | Discussion | Action by" table, one line per row.
function discussionOf(rows: string[][]): string[] {
  const header = rows.slice(0, 4).find((r) => r.some((c) => /^(?:discussion|discussion points?|discussion items?|minutes?|key points?|comments?|notes?)$/.test(normHeader(c))));
  if (!header) return [];
  const names = header.map(normHeader);
  const text = names.findIndex((c) => /^(?:discussion|discussion points?|discussion items?|minutes?|key points?|comments?|notes?)$/.test(c));
  const topic = names.findIndex((c, i) => i !== text && /^(?:topic|subject|agenda item|item|matter|description)$/.test(c));
  return rows.slice(rows.indexOf(header) + 1).flatMap((r) => {
    const said = oneLine(r[text] ?? "");
    const about = oneLine(r[topic] ?? "");
    if (!said) return [];
    return [`- ${about && /[a-z]/i.test(about) ? `**${about}:** ` : ""}${said}`];
  });
}

// When the minutes have no summary of their own: what was covered, made
// only from the document's headings.
function outline(topics: string[]): string {
  const named = [...new Set(topics)].slice(0, 12);
  return named.length ? `Discussed: ${named.join(", ")}.` : "";
}

// The owner's full name, when the minutes use initials or a first name and
// the attendees show who that is.
export function fullOwner(owner: string, people: Person[]): string {
  const separators = /(\s*[,;/&+\n]\s*|\s+and\s+)/i;
  return owner
    .split(separators)
    .map((part) => {
      const t = part.trim();
      if (!t || separators.test(part)) return part.replace(/\n/g, ", ");
      const byInitials = /^[A-Z]{2,4}$/.test(t) ? people.filter((p) => p.initials === t) : [];
      const byFirst = !t.includes(" ") ? people.filter((p) => normName(p.name).split(" ")[0] === normName(t) && p.name.includes(" ")) : [];
      const match = byInitials.length === 1 ? byInitials[0] : byFirst.length === 1 ? byFirst[0] : null;
      return match ? match.name : t;
    })
    .join("");
}

