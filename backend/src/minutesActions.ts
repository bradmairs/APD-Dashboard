// The rules for reading people, dates and statuses in meeting minutes — no
// AI. minutesReader.ts finds the actions, decisions and details in the
// document and uses these to understand them.

// ---- Owners ------------------------------------------------------------------

export function normName(text: string): string {
  return text
    .toLowerCase()
    .replace(/\([^)]*\)/g, " ") // "Brad Mairs (CMP)"
    .replace(/[^a-z\s'-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// An owner cell can name several people: "Brad / Lachlan", "BM, JE".
export function ownerParts(owner: string): string[] {
  return owner
    .replace(/\([^)]*\)/g, " ")
    .split(/[,;/&+\n]|\b(?:and|with)\b/i)
    .map(normName)
    .filter(Boolean);
}

// True when the owner cell names one of `managerNames` (the project
// manager), as a full name, initials ("BM"), "Brad M", "B Mairs", the
// surname, or the first name alone — the first name only when no other
// owner in the same minutes shares it, so "Brad" can't match a different
// Brad.
export function ownerMatches(owner: string, managerNames: string[], allOwners: string[] = []): boolean {
  const parts = ownerParts(owner);
  const others = allOwners.flatMap(ownerParts);
  for (const manager of managerNames) {
    const tokens = normName(manager).split(" ").filter(Boolean);
    if (tokens.length === 0) continue;
    const first = tokens[0];
    const last = tokens[tokens.length - 1];
    const full = tokens.join(" ");
    const forms = new Set([full]);
    if (tokens.length > 1) {
      forms.add(`${first} ${last}`);
      forms.add(`${first} ${last[0]}`);
      forms.add(`${first[0]} ${last}`);
      forms.add(tokens.map((t) => t[0]).join(""));
      forms.add(last);
    }
    for (const part of parts) {
      if (forms.has(part)) return true;
      // An initial on either side: "A. Nguyen" (the manager) is "Alex
      // Nguyen" in the minutes, and "B Mairs" is "Brad Mairs".
      const pt = part.split(" ");
      if (tokens.length > 1 && pt.length > 1 && pt[pt.length - 1] === last) {
        const a = pt[0];
        if ((a.length === 1 || first.length === 1) && a[0] === first[0]) return true;
      }
      if (part === first) {
        // First name alone: only if no other owner has this first name
        // with a different surname.
        const clash = others.some((o) => {
          const t = o.split(" ");
          return t.length > 1 && t[0] === first && t[t.length - 1] !== last;
        });
        if (!clash) return true;
      }
    }
  }
  return false;
}

// ---- Due dates ----------------------------------------------------------------

const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DAY_MS = 86_400_000;

// What a date without a year, or "Friday", is counted from.
export interface DateContext {
  meetingDate?: Date | null;
  nextMeetingDate?: Date | null;
}

function utc(y: number, monthIndex: number, d: number): Date | null {
  const date = new Date(Date.UTC(y, monthIndex, d));
  return date.getUTCMonth() === monthIndex && date.getUTCDate() === d ? date : null;
}

const year = (y: number) => (y < 100 ? 2000 + y : y);

function month(word: string): number {
  const full = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  const w = word.toLowerCase();
  if (w.length < 3) return -1;
  return full.findIndex((m) => m.startsWith(w) || (w === "sept" && m === "september"));
}

// "5 Nov" in minutes of a meeting on 20 October 2026 is 5 November 2026;
// "10 Jan" is January 2027. A little before the meeting is an overdue
// action, not next year's.
function withoutYear(monthIndex: number, d: number, from?: Date | null): Date | null {
  if (!from) return null;
  const thisYear = utc(from.getUTCFullYear(), monthIndex, d);
  if (!thisYear) return null;
  const days = (thisYear.getTime() - from.getTime()) / DAY_MS;
  if (days < -120) return utc(from.getUTCFullYear() + 1, monthIndex, d);
  if (days > 245) return utc(from.getUTCFullYear() - 1, monthIndex, d);
  return thisYear;
}

// "5 Nov 2026", "5 November 2026", "November 5, 2026", "05/11/2026"
// (Australian day/month), "5/11/26", "2026-11-05"; and, counted from the
// meeting, "5 Nov", "5/11", "Friday", "end of November", "next meeting",
// "2 weeks". Anything else ("TBC", "ASAP", "Ongoing") is no due date.
export function parseDueDate(text: string, context: DateContext = {}): Date | null {
  // A date that was moved is often written under the old one: the last counts.
  const lines = text.split("\n").filter((l) => l.trim());
  if (lines.length > 1) {
    for (const l of lines.reverse()) {
      const date = parseDueDate(l, context);
      if (date) return date;
    }
    return parseDueDate(lines.join(" "), context);
  }
  // "End of the week / before mobilisation": whichever half is a date.
  if (/\s\/\s/.test(text) && !/\d\s\/\s\d/.test(text)) {
    for (const part of text.split(/\s\/\s/)) {
      const date = parseDueDate(part, context);
      if (date) return date;
    }
    return null;
  }
  const from = context.meetingDate ?? null;
  const t = text
    .trim()
    .toLowerCase()
    .replace(/(\d)(st|nd|rd|th)\b/g, "$1")
    .replace(/^(?:due|required|complete|completed)?\s*(?:by|before|on|no later than|cob|close of business)?\s*:?\s*(?:cob\s+)?/, "")
    .replace(/[.;,]+$/, "");
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return utc(+m[1], +m[2] - 1, +m[3]);
  // The weekday in front of a date adds nothing.
  const d = t.replace(/^(?:mon|tues?|wed(?:nes)?|thur?s?|fri|sat(?:ur)?|sun)(?:day)?\.?,?\s+(?=\d)/, "");
  m = /^(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*[/.-]\s*(\d{4}|\d{2})\b/.exec(d);
  if (m) return utc(year(+m[3]), +m[2] - 1, +m[1]);
  m = /^(\d{1,2})[\s-]*(?:of\s+)?([a-z]{3,9})\.?,?[\s-]*(\d{4}|\d{2})\b(?!\s*(?::|am|pm))/.exec(d);
  if (m && month(m[2]) >= 0) return utc(year(+m[3]), month(m[2]), +m[1]);
  m = /^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})\b/.exec(d);
  if (m && month(m[1]) >= 0) return utc(+m[3], month(m[1]), +m[2]);
  m = /^(\d{1,2})[\s-]*(?:of\s+)?([a-z]{3,9})\b/.exec(d);
  if (m && month(m[2]) >= 0) return withoutYear(month(m[2]), +m[1], from);
  m = /^(\d{1,2})\/(\d{1,2})$/.exec(d);
  if (m) return withoutYear(+m[2] - 1, +m[1], from);

  m = /^(?:the\s+)?(?:end|late)\s+(?:of\s+)?([a-z]{3,9})(?:\s+(\d{4}))?$/.exec(d) ?? /^([a-z]{3,9})\s+(\d{4})$/.exec(d);
  if (m && month(m[1]) >= 0) {
    const last = (y: number) => new Date(Date.UTC(y, month(m![1]) + 1, 0));
    if (m[2]) return last(+m[2]);
    if (!from) return null;
    const end = last(from.getUTCFullYear());
    return end.getTime() < from.getTime() ? last(from.getUTCFullYear() + 1) : end;
  }
  if (/^(?:the\s+)?next\s+(?:\w+\s+)?meeting$/.test(d)) return context.nextMeetingDate ?? null;
  if (!from) return null;
  const after = (days: number) => new Date(from.getTime() + days * DAY_MS);
  if (/^tomorrow$/.test(d)) return after(1);
  if (/^(?:eom|end\s+of\s+(?:the\s+|this\s+)?month)$/.test(d)) {
    return new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth() + 1, 0));
  }
  if (/^(?:eow|end\s+of\s+(?:the\s+|this\s+)?week)$/.test(d)) return after((5 - from.getUTCDay() + 7) % 7);
  if (/^next\s+week$/.test(d)) return after(((5 - from.getUTCDay() + 7) % 7) + 7);
  m = /^(?:in\s+|within\s+)?(\d{1,2}|one|two|three|four)\s+(day|week|month)s?(?:\s+time)?$/.exec(d);
  if (m) {
    const n = { one: 1, two: 2, three: 3, four: 4 }[m[1]] ?? +m[1];
    if (m[2] !== "month") return after(n * (m[2] === "week" ? 7 : 1));
    const date = new Date(from);
    date.setUTCMonth(date.getUTCMonth() + n);
    return date;
  }
  m = /^(?:this\s+|next\s+)?(mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday|s|r|rs)?$/.exec(d);
  if (m) return after((WEEKDAYS.indexOf(m[1]) - from.getUTCDay() + 7) % 7 || 7);
  return null;
}

// ---- Statuses ------------------------------------------------------------------

const CLOSED_STATUS = /^(closed|complete|completed|done|finished|resolved|cancelled|superseded|100\s*%|n\/?a)(?![a-z])/i;
const STARTED_STATUS = /^(in[\s-]progress|on[\s-]?going|under\s?way|started|commenced|partial)/i;

export function isClosedStatus(status: string): boolean {
  return CLOSED_STATUS.test(status.trim());
}

export function isStartedStatus(status: string): boolean {
  return STARTED_STATUS.test(status.trim());
}

// ---- The same action, in other words -------------------------------------------

const STOPWORDS = new Set(["the", "and", "for", "with", "from", "that", "this", "into", "about", "then", "will", "all", "any", "are", "has", "have"]);
const SYNONYMS: Record<string, string> = {
  issue: "send", email: "send", forward: "send", submit: "send", provide: "send",
  phone: "call", ring: "call", contact: "call",
  finalize: "finalise", organize: "organise", arrange: "organise",
};

function words(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, " ")
      .split(/\s+/)
      .filter((w) => (w.length > 2 || /\d/.test(w)) && !STOPWORDS.has(w))
      .map((w) => (/\d/.test(w) ? w : SYNONYMS[w] ?? (w.length > 4 ? w.replace(/s$/, "") : w)))
  );
}

// How alike two actions are worded, 0 to 1. Minutes repeat an open action
// from meeting to meeting with small changes ("Issue RFI 12" / "Issue RFI 12
// to designer"); different numbers mean different actions ("RFI 13").
export function sameActionScore(a: string, b: string): number {
  const plain = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  if (plain(a) === plain(b)) return 1;
  const [wa, wb] = [words(a), words(b)];
  const numbers = (w: Set<string>) => [...w].filter((x) => /\d/.test(x)).sort().join(" ");
  if (numbers(wa) !== numbers(wb)) return 0;
  const small = Math.min(wa.size, wb.size);
  if (small < 3) return 0;
  const shared = [...wa].filter((w) => wb.has(w)).length;
  const contained = shared / small;
  const overall = shared / (wa.size + wb.size - shared);
  return contained >= 0.75 && overall >= 0.5 ? (contained + overall) / 2 : 0;
}
