// Turns a PDF's text back into the same simple HTML mammoth makes from a
// Word document (<h2>, <p>, <li>, <table>), so minutes in either format go
// through one reader (see minutesActions.ts) — no AI.
//
// A PDF has no tables, only text at positions and drawn lines. Word and
// other programs draw a border round each cell, so the table is rebuilt
// from those lines: text between the same lines is one cell. A table with
// no drawn lines comes out as ordinary paragraphs.

import os from "os";
import type { PDFPageProxy } from "pdfjs-dist";
import { ScannedPage, readScannedPage, startReader } from "./minutesScan";

export interface Seg {
  // Along the line, and where the line sits on the other axis.
  from: number;
  to: number;
  at: number;
}

export interface Word {
  text: string;
  x: number;
  y: number;
  width: number;
  size: number;
  bold?: boolean;
}

interface Row {
  top: number;
  bottom: number;
  // Column edges, left to right.
  edges: number[];
}

type Matrix = [number, number, number, number, number, number];

const MAX_PAGES = 60;
const NEAR = 3; // points: lines this close are the same line

const multiply = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1],
  m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3],
  m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4],
  m[1] * n[4] + m[3] * n[5] + m[5],
];

const escapeHtml = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// The horizontal and vertical lines drawn on a page, in page coordinates.
function drawnLines(
  ops: { fnArray: number[]; argsArray: unknown[][] },
  OPS: Record<string, number>
): { across: Seg[]; down: Seg[] } {
  const across: Seg[] = [];
  const down: Seg[] = [];
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  const saved: Matrix[] = [];

  const line = (x1: number, y1: number, x2: number, y2: number) => {
    const w = Math.abs(x2 - x1);
    const h = Math.abs(y2 - y1);
    if (h < 1.5 && w > 4) across.push({ from: Math.min(x1, x2), to: Math.max(x1, x2), at: (y1 + y2) / 2 });
    else if (w < 1.5 && h > 4) down.push({ from: Math.min(y1, y2), to: Math.max(y1, y2), at: (x1 + x2) / 2 });
  };

  ops.fnArray.forEach((fn, i) => {
    const args = ops.argsArray[i];
    if (fn === OPS.save) saved.push(ctm);
    else if (fn === OPS.restore) ctm = saved.pop() ?? ctm;
    else if (fn === OPS.transform) ctm = multiply(ctm, args as unknown as Matrix);
    else if (fn === OPS.constructPath) {
      const paint = args[0] as number;
      // Clipping areas and page backgrounds aren't drawn lines.
      if (paint === OPS.endPath) return;
      const filledOnly = paint === OPS.fill || paint === OPS.eoFill;
      const path = Object.values(((args[1] as unknown[]) ?? [])[0] ?? {}) as number[];
      let shape: [number, number][] = [];
      const finish = () => {
        if (shape.length > 1) {
          const xs = shape.map((p) => p[0]);
          const ys = shape.map((p) => p[1]);
          const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
          if (x2 - x1 < 3 || y2 - y1 < 3) {
            // A line, or a border drawn as a very thin box.
            if (x2 - x1 > y2 - y1) line(x1, (y1 + y2) / 2, x2, (y1 + y2) / 2);
            else line((x1 + x2) / 2, y1, (x1 + x2) / 2, y2);
          } else if (!filledOnly) {
            shape.forEach((p, j) => j > 0 && line(...shape[j - 1], ...p));
          }
        }
        shape = [];
      };
      const point = (x: number, y: number) =>
        shape.push([ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]]);
      for (let k = 0; k < path.length; ) {
        const op = path[k++];
        if (op === 0) {
          finish();
          point(path[k], path[k + 1]);
          k += 2;
        } else if (op === 1) {
          point(path[k], path[k + 1]);
          k += 2;
        } else if (op === 2) {
          point(path[k + 4], path[k + 5]);
          k += 6;
        } else if (op === 3 && shape.length) {
          shape.push(shape[0]);
        }
      }
      finish();
    }
  });
  return { across, down };
}

// Nearby positions as one, in order.
function cluster(values: number[]): number[] {
  const out: number[] = [];
  for (const v of [...values].sort((a, b) => a - b)) {
    if (out.length === 0 || v - out[out.length - 1] > NEAR) out.push(v);
  }
  return out;
}

// Table rows: the space between two lines across, with the lines down
// between them as the columns. Some styles only draw part of that:
//   • every second row, or only the header, has its lines down: the others
//     (still boxed in at the sides) take theirs from the row next to them;
//   • no lines down at all, or just a box round the outside: the columns
//     are the gaps that run down through every row.
function tableRows({ across, down }: { across: Seg[]; down: Seg[] }, words: Word[]): Row[] {
  type Part = Row & { from: number; to: number };
  const ys = cluster(across.map((s) => s.at)).reverse(); // top of the page first
  const extent = (y: number) => {
    const at = across.filter((s) => Math.abs(s.at - y) <= NEAR);
    return [Math.min(...at.map((s) => s.from)), Math.max(...at.map((s) => s.to))];
  };
  const parts = ys.slice(0, -1).map((top, i): Part => {
    const bottom = ys[i + 1];
    const middle = (top + bottom) / 2;
    const edges = cluster(down.filter((s) => s.from < middle && s.to > middle).map((s) => s.at));
    const [[f1, t1], [f2, t2]] = [extent(top), extent(bottom)];
    const boxed = Math.abs(f1 - f2) < 6 && Math.abs(t1 - t2) < 6 && t1 - f1 > 150;
    return { top, bottom, edges, from: boxed ? f1 : NaN, to: boxed ? t1 : NaN };
  });
  const wordsIn = (r: Part) => words.filter((w) => w.y < r.top && w.y > r.bottom && w.x > r.from - 3 && w.x < r.to);

  // Take the columns from the row above or below, if this row's text fits them.
  const borrow = (row: Part, next: Part | undefined) => {
    if (!next || row.edges.length !== 2 || next.edges.length < 3 || Number.isNaN(row.from)) return;
    const [first, last] = [next.edges[0], next.edges[next.edges.length - 1]];
    if (Math.abs(first - row.from) > 6 || Math.abs(last - row.to) > 6) return;
    const cut = (w: Word) => next.edges.slice(1, -1).some((e) => w.x < e - 4 && w.x + w.width > e + 4);
    if (!wordsIn(row).some(cut)) row.edges = next.edges;
  };
  parts.forEach((r, i) => borrow(r, parts[i - 1]));
  [...parts].reverse().forEach((r, i, list) => borrow(r, list[i - 1]));

  const byGaps = (run: Part[]) => {
    if (run.length < 2) return;
    const edges = [run[0].from - 1];
    let reach = -Infinity;
    for (const w of run.flatMap(wordsIn).sort((a, b) => a.x - b.x)) {
      if (reach > -Infinity && w.x - reach > 6) edges.push(w.x - 2);
      reach = Math.max(reach, w.x + w.width);
    }
    edges.push(run[0].to + 1);
    // Three columns or more, or it's just ruled-off text.
    if (edges.length >= 4) run.forEach((r) => (r.edges = edges));
  };
  let run: Part[] = [];
  for (const r of parts) {
    if (r.edges.length < 3 && !Number.isNaN(r.from)) run.push(r);
    else {
      byGaps(run);
      run = [];
    }
  }
  byGaps(run);
  return parts.filter((r) => r.edges.length >= 3).map(({ top, bottom, edges }) => ({ top, bottom, edges }));
}

// Words close together can arrive as one piece that runs across a column
// line; cut it at the space nearest the line.
function splitAtEdges(word: Word, edges: number[]): Word[] {
  const edge = edges.find((e) => word.x < e - 1 && word.x + word.width > e + 1);
  if (edge === undefined) return [word];
  const guess = ((edge - word.x) / word.width) * word.text.length;
  let cut = -1;
  for (let i = 0; i < word.text.length; i++) {
    if (word.text[i] === " " && (cut < 0 || Math.abs(i - guess) < Math.abs(cut - guess))) cut = i;
  }
  if (cut < 0) return [word];
  const share = cut / word.text.length;
  return [
    { ...word, text: word.text.slice(0, cut), width: Math.min(word.width * share, edge - word.x) },
    ...splitAtEdges({ ...word, text: word.text.slice(cut + 1), x: edge + 1, width: word.x + word.width - edge - 1 }, edges),
  ];
}

interface Line {
  text: string;
  x: number;
  right: number;
  y: number;
  size: number;
  bold: boolean;
}

// Words into lines, top to bottom.
function linesOf(words: Word[]): Line[] {
  const rows: Word[][] = [];
  for (const w of [...words].sort((a, b) => b.y - a.y || a.x - b.x)) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - w.y) <= Math.max(2, w.size * 0.35)) row.push(w);
    else rows.push([w]);
  }
  return rows.map((row) => {
    row.sort((a, b) => a.x - b.x);
    let text = "";
    let right = 0;
    for (const w of row) {
      const gap = text && w.x - right > w.size * 0.12 && !text.endsWith(" ") && !w.text.startsWith(" ");
      text += (gap ? " " : "") + w.text;
      right = Math.max(right, w.x + w.width);
    }
    return { text: text.replace(/\s+/g, " ").trim(), x: row[0].x, right, y: row[0].y, size: Math.max(...row.map((w) => w.size)), bold: row.every((w) => w.bold) };
  });
}

// A line broken at a hyphen ("non-" / "destructive") keeps no space.
const joinWrapped = (text: string, next: string) => (!text || /\p{L}[-/]$/u.test(text) ? text + next : `${text} ${next}`);

// The lines of a cell. One long word with no spaces fills a narrow column
// and is broken wherever it reaches the edge ("certification/availabi",
// "lity"), so it's put back together.
function cellOf(lines: Line[]): string {
  return lines.reduce((text, line, i) => {
    const above = lines[i - 1]?.text ?? "";
    const broken = above.length >= 18 && /^\S+\/\S*\p{L}$/u.test(above) && /^\p{Ll}/u.test(line.text);
    return broken ? text + line.text : joinWrapped(text, line.text);
  }, "");
}

const BULLET = /^(?:[•●▪◦·‣*\uf0b7\uf0a7o–-]|\(?(?:\d{1,2}|[a-z])[.)])\s+/;

// Lines outside tables: headings (bigger text), bullets and paragraphs,
// with a wrapped line joined to the one before.
function textHtml(lines: Line[], bodySize: number, rightEdge: number): string {
  const blocks: { tag: string; text: string; last: Line }[] = [];
  for (const line of lines) {
    if (!line.text) continue;
    const previous = blocks[blocks.length - 1];
    const heading = line.size > bodySize * 1.12;
    // Bold on a line of its own is a heading too, even a numbered one.
    const strong = !heading && line.bold;
    const bullet = !strong && BULLET.test(line.text);
    const wraps =
      previous &&
      !bullet &&
      previous.last.bold === line.bold &&
      !(strong && BULLET.test(line.text)) &&
      Math.abs(previous.last.size - line.size) < 0.5 &&
      previous.last.y - line.y > 0 &&
      previous.last.y - line.y < line.size * 1.75 &&
      previous.last.right > rightEdge * 0.82;
    if (wraps) {
      previous.text = joinWrapped(previous.text, line.text);
      previous.last = line;
    } else if (previous?.tag === "h2" && heading && Math.abs(previous.last.size - line.size) < 0.5 && previous.last.y - line.y > 0 && previous.last.y - line.y < line.size * 1.5) {
      // A title over two lines.
      previous.text += `\n${line.text}`;
      previous.last = line;
    } else {
      const tag = heading ? "h2" : bullet ? "li" : "p";
      blocks.push({ tag, text: bullet && !heading ? line.text.replace(BULLET, "") : line.text, last: line });
    }
  }
  return blocks
    .map((b) => {
      const text = escapeHtml(b.text).replace(/\n/g, "<br />");
      return `<${b.tag}>${b.tag === "p" && b.last.bold ? `<strong>${text}</strong>` : text}</${b.tag}>`;
    })
    .join("\n");
}

// A header row printed again. On a scan it isn't read the same to the letter.
function sameHeader(a: string[], b: string[]): boolean {
  const plain = (t = "") => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return a.length === b.length && a.some(Boolean) && a.filter((c, i) => plain(c) !== plain(b[i])).length <= (a.length > 3 ? 1 : 0);
}

// Scans are read one document at a time, two pages at once where the server
// has the processors for it.
const LANES = os.availableParallelism() >= 4 ? 2 : 1;
let scanning: Promise<unknown> = Promise.resolve();

async function readScans(scans: (() => Promise<PDFPageProxy>)[], use: (i: number, scan: ScannedPage) => void, onPage?: (page: number, pages: number) => void) {
  const before = scanning;
  let finished = () => {};
  scanning = new Promise<void>((resolve) => (finished = resolve));
  await before;
  let [next, done] = [0, 0];
  onPage?.(0, scans.length);
  try {
    await Promise.all(
      Array.from({ length: Math.min(LANES, scans.length) }, async () => {
        const reader = await startReader();
        try {
          while (next < scans.length) {
            const i = next++;
            const page = await scans[i]();
            use(i, await readScannedPage(page, reader));
            page.cleanup();
            onPage?.(++done, scans.length);
          }
        } finally {
          await reader.worker.terminate();
        }
      })
    );
  } finally {
    finished();
  }
}

export async function pdfToHtml(data: Uint8Array, onPage?: (page: number, pages: number) => void): Promise<string> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({ data: new Uint8Array(data), verbosity: 0 });
  const doc = await task.promise;
  const pictures: number[] = [pdfjs.OPS.paintImageXObject, pdfjs.OPS.paintInlineImageXObject, pdfjs.OPS.paintImageMaskXObject, pdfjs.OPS.paintImageXObjectRepeat];
  try {
    const pages: { words: Word[]; rows: Row[] }[] = [];
    const scanned: number[] = [];
    for (let n = 1; n <= Math.min(doc.numPages, MAX_PAGES); n++) {
      const page = await doc.getPage(n);
      const [content, ops] = [await page.getTextContent(), await page.getOperatorList()];
      // Only the font's own name says that it's bold.
      const boldFonts = new Map<string, boolean>();
      const isBold = (font: string) => {
        if (!boldFonts.has(font)) {
          const loaded = page.commonObjs.has(font) ? (page.commonObjs.get(font) as { name?: string; bold?: boolean } | null) : null;
          boldFonts.set(font, !!loaded && (loaded.bold === true || /bold|black|heavy/i.test(loaded.name ?? "")));
        }
        return boldFonts.get(font)!;
      };
      const words: Word[] = content.items.flatMap((item) =>
        "str" in item && item.str.trim()
          ? [
              {
                text: item.str,
                x: item.transform[4],
                y: item.transform[5],
                width: item.width,
                size: Math.hypot(item.transform[2], item.transform[3]) || item.height,
                bold: isBold(item.fontName),
              },
            ]
          : []
      );
      const lines = drawnLines(ops, pdfjs.OPS as unknown as Record<string, number>);
      // Next to no text, but a picture: a scanned page.
      const letters = words.reduce((sum, w) => sum + w.text.length, 0);
      if (letters < 40 && ops.fnArray.some((fn) => pictures.includes(fn))) {
        scanned.push(n);
      }
      pages.push({ words, rows: tableRows(lines, words) });
      page.cleanup();
    }
    if (scanned.length) {
      await readScans(
        scanned.map((n) => () => doc.getPage(n)),
        (i, scan) => {
          if (scan.words.length > pages[scanned[i] - 1].words.length) pages[scanned[i] - 1] = { words: scan.words, rows: tableRows(scan, scan.words) };
        },
        onPage
      );
    }

    // Headers and footers: the same words (page numbers aside) at the same
    // height on most pages.
    if (pages.length > 1) {
      const key = (l: Line) => `${Math.round(l.y / 4)}|${l.text.replace(/\d+/g, "#")}`;
      const seen = new Map<string, number>();
      for (const p of pages) for (const k of new Set(linesOf(p.words).map(key))) seen.set(k, (seen.get(k) ?? 0) + 1);
      for (const p of pages) {
        const repeated = linesOf(p.words).filter((l) => seen.get(key(l))! > Math.max(1, pages.length / 2));
        const [low, high] = [Math.min(...p.words.map((w) => w.y)), Math.max(...p.words.map((w) => w.y))];
        const edge = (y: number) => y < low + 30 || y > high - 30;
        p.words = p.words.filter((w) => !repeated.some((l) => edge(l.y) && Math.abs(l.y - w.y) < 3));
      }
    }

    // The size most of the text is in.
    const sizes = new Map<number, number>();
    for (const w of pages.flatMap((p) => p.words)) {
      const size = Math.round(w.size * 2) / 2;
      sizes.set(size, (sizes.get(size) ?? 0) + w.text.length);
    }
    const bodySize = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 11;
    const rightEdge = Math.max(0, ...pages.flatMap((p) => p.words.map((w) => w.x + w.width)));

    const html: string[] = [];
    let table: { cells: string[][]; edges: number[]; bottom: number } | null = null;
    const endTable = () => {
      if (!table) return;
      html.push(
        `<table>${table.cells
          .map((r) => `<tr>${r.map((c) => `<td>${c.split("\n").map((l) => `<p>${escapeHtml(l)}</p>`).join("")}</td>`).join("")}</tr>`)
          .join("")}</table>`
      );
      table = null;
    };

    for (const { words, rows } of pages) {
      const inRow = (w: Word, r: Row) => {
        const y = w.y + w.size * 0.3;
        return y < r.top && y > r.bottom && w.x > r.edges[0] - 2 && w.x < r.edges[r.edges.length - 1];
      };
      const free = words.filter((w) => !rows.some((r) => inRow(w, r)));
      const flush = (above: number, below: number) => {
        const text = textHtml(linesOf(free.filter((w) => w.y <= above && w.y > below)), bodySize, rightEdge);
        if (text) {
          endTable();
          html.push(text);
        }
      };
      let from = Infinity;
      for (const row of rows) {
        flush(from, row.top);
        const current = table as { cells: string[][]; edges: number[]; bottom: number } | null;
        const sameColumns =
          current &&
          current.edges.length === row.edges.length &&
          current.edges.every((e, i) => Math.abs(e - row.edges[i]) < 6);
        // A gap on the same page means another table.
        const joined = current && (current.bottom === Infinity || Math.abs(current.bottom - row.top) <= NEAR);
        if (current && !(joined && (sameColumns || current.bottom !== Infinity))) endTable();
        table ??= { cells: [], edges: row.edges, bottom: row.bottom };
        const inside = words.filter((w) => inRow(w, row)).flatMap((w) => splitAtEdges(w, row.edges));
        const cells = row.edges.slice(0, -1).map((left, i) =>
          cellOf(linesOf(inside.filter((w) => w.x >= left - 2 && w.x < row.edges[i + 1] - 1)))
        );
        // The rest of a row cut in two by the page break: no number or owner of its own.
        const above = table.cells[table.cells.length - 1];
        // The header printed again at the top of the page; what's under it
        // may still be the rest of the last row.
        if (table.bottom === Infinity && table.cells.length > 1 && sameHeader(cells, table.cells[0])) {
          from = row.bottom;
          continue;
        }
        const filled = cells.filter(Boolean).length;
        if (table.bottom === Infinity && above && filled > 0 && filled < cells.length && !cells[0] && above.length === cells.length) {
          cells.forEach((c, i) => c && (above[i] = `${above[i]} ${c}`.trim()));
        } else if (filled > 0) table.cells.push(cells);
        table.bottom = row.bottom;
        from = row.bottom;
      }
      flush(from, -Infinity);
      // Still open at the foot of the page: it may carry on overleaf.
      if (table) (table as { bottom: number }).bottom = Infinity;
    }
    endTable();
    // A full stop at the end is easily read as a comma.
    return scanned.length ? html.join("\n").replace(/,(?=<\/(?:p|li)>)/g, ".") : html.join("\n");
  } finally {
    await task.destroy();
  }
}
