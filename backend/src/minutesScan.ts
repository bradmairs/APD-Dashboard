// Reads the pages of a scanned PDF, which are only pictures: finds the words
// and the ruled lines, in the same form minutesPdf.ts gets from an ordinary
// PDF, so everything after that is shared. The text recognition (Tesseract)
// runs in this server's own process from files installed with it. Nothing is
// sent anywhere, and it needs no internet connection.

import path from "path";
import type { Canvas } from "@napi-rs/canvas";
import type { PDFPageProxy } from "pdfjs-dist";
import type { PSM, RecognizeResult, Worker } from "tesseract.js";
import type { Seg, Word } from "./minutesPdf";

export interface ScannedPage {
  words: Word[];
  across: Seg[];
  down: Seg[];
}

export interface Reader {
  worker: Worker;
  // The way round the document's pages were scanned, once known.
  turn?: number;
}

type Make = (w: number, h: number) => Canvas;

const DPI = 300;
const PX = DPI / 72; // pixels to a point
const DARK = 150;
// Hairlines come out grey.
const FAINT = 205;
// Longer than any stroke of a letter, shorter than a table's cells.
const MIN_ACROSS = 0.5 * DPI;
const MIN_DOWN = 0.19 * DPI;
const THICKEST = 0.045 * DPI;
// Pages this unclear are tried turned round: a sheet scanned sideways.
const UNCLEAR = 55;

interface Grey {
  px: Uint8Array;
  w: number;
  h: number;
}

function greyOf(canvas: Canvas): Grey {
  const { width: w, height: h } = canvas;
  const { data } = canvas.getContext("2d").getImageData(0, 0, w, h);
  const px = new Uint8Array(w * h);
  const shades = new Uint32Array(256);
  for (let i = 0, j = 0; i < px.length; i++, j += 4) shades[(px[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8)]++;
  // Grey or yellowed paper counts as white: the commonest light shade.
  let paper = 255;
  for (let v = 255; v > 150; v--) if (shades[v] > shades[paper]) paper = v;
  if (paper < 250) for (let i = 0; i < px.length; i++) px[i] = Math.min(255, (px[i] * 255) / paper);
  return { px, w, h };
}

const hasInk = ({ px }: Grey) => px.reduce((n, v) => n + (v < DARK ? 1 : 0), 0) > 30;

// How far the page is tilted, in degrees: the angle at which its text and
// lines fall into the sharpest rows.
export function tiltOf({ px, w, h }: Grey): number {
  const best = (from: number, to: number, by: number, step: number) => {
    const points: number[] = [];
    for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (px[y * w + x] < DARK) points.push(x - w / 2, y);
    if (points.length < 400) return 0;
    const spare = Math.ceil((w * 0.05) / step);
    const score = (deg: number) => {
      const slope = Math.tan((deg * Math.PI) / 180);
      const rows = new Uint32Array(Math.ceil(h / step) + spare * 2);
      for (let i = 0; i < points.length; i += 2) rows[Math.round((points[i + 1] - points[i] * slope) / step) + spare]++;
      let sum = 0;
      for (let i = 1; i < rows.length; i++) sum += (rows[i] - rows[i - 1]) ** 2;
      return sum;
    };
    let [angle, top] = [0, -1];
    for (let a = from; a <= to + 1e-9; a += by) {
      const s = score(a);
      if (s > top) [angle, top] = [a, s];
    }
    return angle;
  };
  const rough = best(-4, 4, 0.5, 3);
  return best(rough - 0.5, rough + 0.5, 0.05, 1);
}

interface Run {
  from: number;
  to: number;
  first: number;
  last: number;
}

// Long dark runs along rows (or columns), as lines with a thickness.
function runsOf({ px, w, h }: Grey, columns: boolean, shortest: number): Run[] {
  const [along, lanes] = columns ? [h, w] : [w, h];
  const at = columns ? (a: number, l: number) => px[a * w + l] : (a: number, l: number) => px[l * w + a];
  const done: Run[] = [];
  let open: Run[] = [];
  for (let lane = 1; lane < lanes - 2; lane++) {
    const found: { from: number; to: number }[] = [];
    let start = -1;
    let gap = 0;
    for (let a = 0; a <= along; a++) {
      // A hair of tilt moves a line to the next row partway along.
      const dark = a < along && (at(a, lane) < FAINT || at(a, lane - 1) < FAINT || at(a, lane + 1) < FAINT || at(a, lane + 2) < FAINT);
      if (dark) {
        if (start < 0) start = a;
        gap = 0;
      } else if (start >= 0 && (++gap > 3 || a === along)) {
        if (a - gap - start >= shortest) found.push({ from: start, to: a - gap });
        start = -1;
        gap = 0;
      }
    }
    // A run goes on while its stretch stays mostly dark.
    for (const r of open) {
      let dark = 0;
      for (let a = r.from; a < r.to; a++) if (at(a, lane) < FAINT) dark++;
      if (dark > (r.to - r.from) * 0.55) r.last = lane;
    }
    const slack = 0.05 * DPI;
    for (const f of found) {
      if (!open.some((r) => r.last === lane && f.from > r.from - slack && f.to < r.to + slack)) open.push({ ...f, first: lane, last: lane });
    }
    done.push(...open.filter((r) => r.last < lane - 3));
    open = open.filter((r) => r.last >= lane - 3);
  }
  return [...done, ...open];
}

type Line = { from: number; to: number; at: number };

// Pieces of one line, broken by faint print, joined up again.
function joined(runs: Run[]): Run[] {
  const out: Run[] = [];
  for (const r of [...runs].sort((a, b) => a.from - b.from)) {
    const before = out.find((o) => Math.abs(o.first + o.last - r.first - r.last) <= 12 && r.from <= o.to + 0.12 * DPI);
    if (before) {
      before.to = Math.max(before.to, r.to);
      before.first = Math.min(before.first, r.first);
      before.last = Math.max(before.last, r.last);
    } else out.push({ ...r });
  }
  return out;
}

// Shaded cells: areas that stay mostly dark with the writing in them,
// whichever is the darker of the two.
function shadedIn({ px, w, h }: Grey): Run[] {
  const tile = Math.round(0.07 * DPI);
  const [tw, th] = [Math.floor(w / tile), Math.floor(h / tile)];
  // How much of a rectangle is dark, looking at one pixel in four.
  const share = (x0: number, x1: number, y0: number, y1: number) => {
    let [dark, all] = [0, 0];
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y += 2) for (let x = Math.max(0, x0); x < Math.min(w, x1); x += 2) (all++, px[y * w + x] < FAINT && dark++);
    return all ? dark / all : 0;
  };
  const done: Run[] = [];
  let open: Run[] = [];
  for (let ty = 0; ty <= th; ty++) {
    const spans: Run[] = [];
    for (let tx = 0; tx < tw && ty < th; tx++) {
      if (share(tx * tile, (tx + 1) * tile, ty * tile, (ty + 1) * tile) < 0.4) continue;
      // Bold writing can fill a tile or two.
      const before = spans[spans.length - 1];
      if (before && tx - before.to <= 2) before.to = tx + 1;
      else spans.push({ from: tx, to: tx + 1, first: ty, last: ty });
    }
    const next = spans.filter((s) => s.to - s.from >= 4).map((s) => {
      const same = open.find((r) => Math.abs(r.from - s.from) <= 1 && Math.abs(r.to - s.to) <= 1);
      return same ? Object.assign(same, { last: ty }) : s;
    });
    const waiting = open.filter((r) => !next.includes(r) && ty - r.last < 2 && ty < th);
    done.push(...open.filter((r) => !next.includes(r) && !waiting.includes(r)));
    open = [...next, ...waiting];
  }
  return done.flatMap((r) => {
    // From tiles to the exact edges.
    const [x0, x1, y0, y1] = [r.from * tile, r.to * tile, r.first * tile, (r.last + 1) * tile];
    let [from, to, first, last] = [x0 - tile, x1 + tile, y0 - tile, y1 + tile];
    while (from < x1 && share(from, from + 2, y0, y1) < 0.6) from++;
    while (to > from && share(to - 2, to, y0, y1) < 0.6) to--;
    while (first < y1 && share(from, to, first, first + 2) < 0.6) first++;
    while (last > first && share(from, to, last - 2, last) < 0.6) last--;
    // Shading is solid along its edges; a big bold heading isn't.
    const solid = [share(from + 3, to - 3, first + 2, first + 5), share(from + 3, to - 3, last - 5, last - 2), share(from + 2, from + 5, first + 3, last - 3), share(to - 5, to - 2, first + 3, last - 3)].every((e) => e > 0.8);
    const big = to - from >= MIN_ACROSS / 2 && last - first >= 0.12 * DPI;
    return big && solid && share(from, to, first, last) > 0.6 ? [{ from: Math.max(0, from), to: Math.min(w, to), first: Math.max(0, first), last: Math.min(h - 1, last) }] : [];
  });
}

// The ruled lines, which of them are thin enough to rub out, and the shaded
// blocks, whose edges count as lines too.
function linesIn(grey: Grey) {
  const { px, w, h } = grey;
  const thin = (r: Run) => r.last - r.first <= THICKEST;
  const blocks = shadedIn(grey);
  // Lines are looked for with the blocks left out.
  const plain = blocks.length ? px.slice() : px;
  for (const b of blocks) for (let y = Math.max(0, b.first - 2); y <= Math.min(h - 1, b.last + 2); y++) plain.fill(255, y * w + Math.max(0, b.from - 2), y * w + Math.min(w, b.to + 3));
  const rows = runsOf({ px: plain, w, h }, false, MIN_ACROSS / 2);
  // A line has paper above and below it; the foot of a row of letters has letters.
  const clear = (r: Run) => {
    const sides = [r.first - 5, r.first - 1, r.last + 3, r.last + 6].map((y) => Math.min(h - 1, Math.max(0, y)) * w);
    let bare = 0;
    for (let x = r.from; x < r.to; x++) if (sides.every((y) => plain[y + x] >= FAINT)) bare++;
    return bare > (r.to - r.from) * (r.to - r.from < 1.5 * DPI ? 0.9 : 0.75);
  };
  const thinAcross = joined(rows.filter((r) => thin(r) && clear(r))).filter((r) => r.to - r.from >= MIN_ACROSS);
  const across: Line[] = [
    ...thinAcross.map((r) => ({ from: r.from, to: r.to, at: (r.first + r.last) / 2 })),
    ...blocks.flatMap((b) => [b.first, b.last].map((at) => ({ from: b.from, to: b.to, at }))),
  ];

  const near = 0.05 * DPI;
  const meets = (x: number, y: number) => across.some((l) => Math.abs(l.at - y) < near && x > l.from - near && x < l.to + near);
  const thinDown = joined(runsOf({ px: plain, w, h }, true, MIN_DOWN).filter(thin)).filter((r) => {
    const x = (r.first + r.last) / 2;
    // A tall letter in a big heading isn't a line: lines run between others.
    return r.to - r.from > 0.6 * DPI || (meets(x, r.from) && meets(x, r.to));
  });
  const down: Line[] = [
    ...thinDown.map((r) => ({ from: r.from, to: r.to, at: (r.first + r.last) / 2 })),
    ...blocks.flatMap((b) => [b.from, b.to].map((at) => ({ from: b.first, to: b.last, at }))),
  ];
  return { across, down, blocks, thinAcross, thinDown };
}

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
  narrow: boolean;
}

// The columns of each table. Each is read on its own: cells side by side
// don't line up, and reading across them mixes up their lines.
function columnsOf(across: Line[], down: Line[], inkAcross: (x0: number, x1: number, y0: number, y1: number) => [number, number] | null): Box[] {
  const near = 0.05 * DPI;
  const levels = [...across].sort((a, b) => a.at - b.at).reduce<number[]>((out, l) => (out.length && l.at - out[out.length - 1] < near / 2 ? out : [...out, l.at]), []);
  const rows = levels.slice(0, -1).map((top, i) => {
    const mid = (top + levels[i + 1]) / 2;
    const edges = down
      .filter((d) => d.from < mid && d.to > mid)
      .map((d) => d.at)
      .sort((a, b) => a - b)
      .filter((e, j, all) => j === 0 || e - all[j - 1] > near);
    return { top, bottom: levels[i + 1], edges };
  });
  // A shaded heading row shows only its sides: its columns are the next row's.
  rows.forEach((row, i) => {
    const next = rows[i + 1]?.edges ?? [];
    if (row.edges.length === 2 && next.length > 2 && Math.abs(row.edges[0] - next[0]) < near && Math.abs(row.edges[1] - next[next.length - 1]) < near) row.edges = next;
  });
  const tables: ((typeof rows)[number] & { tops: number[] })[] = [];
  for (const row of rows) {
    if (row.edges.length < 3) continue;
    const above = tables[tables.length - 1];
    if (above && above.bottom === row.top && above.edges.length === row.edges.length && above.edges.every((e, j) => Math.abs(e - row.edges[j]) < near)) {
      above.bottom = row.bottom;
      above.tops.push(row.top);
    } else tables.push({ ...row, tops: [row.top] });
  }
  return tables.flatMap((t) =>
    t.edges.slice(0, -1).flatMap((side, j): Box[] => {
      const ink = inkAcross(Math.round(side) + 4, Math.round(t.edges[j + 1]) - 4, Math.round(t.top) + 4, Math.round(t.bottom) - 4);
      if (!ink) return [];
      // One that's mostly empty is read without the empty part, which hides a
      // lone number.
      const full = t.edges[j + 1] - side - 6;
      const sparse = ink[1] - ink[0] < full * 0.4;
      const [x, width] = sparse ? [ink[0], ink[1] - ink[0]] : [Math.round(side) + 3, Math.round(full)];
      // A narrow column of numbers is too little to go on as a whole: cell by cell.
      const narrow = width < 0.6 * DPI;
      return narrow
        ? t.tops.map((y, i) => ({ x, y, w: width, h: (t.tops[i + 1] ?? t.bottom) - y, narrow }))
        : [{ x, y: t.top, w: width, h: t.bottom - t.top, narrow }];
    })
  );
}

const middle = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

function turned(source: Canvas, degrees: number, make: Make): Canvas {
  const quarter = Math.abs(degrees) === 90;
  const [w, h] = quarter ? [source.height, source.width] : [source.width, source.height];
  const out = make(w, h);
  const g = out.getContext("2d");
  g.fillStyle = "white";
  g.fillRect(0, 0, w, h);
  g.translate(w / 2, h / 2);
  g.rotate((degrees * Math.PI) / 180);
  g.drawImage(source, -source.width / 2, -source.height / 2);
  return out;
}

export async function startReader(): Promise<Reader> {
  const { createWorker } = await import("tesseract.js");
  const data = path.dirname(require.resolve("@tesseract.js-data/eng/package.json"));
  const worker = await createWorker("eng", 1, { langPath: path.join(data, "4.0.0_best_int"), gzip: true, cacheMethod: "none" });
  await worker.setParameters({ user_defined_dpi: String(DPI), preserve_interword_spaces: "0", debug_file: "/dev/null" } as object);
  return { worker };
}

export async function readScannedPage(page: PDFPageProxy, reader: Reader): Promise<ScannedPage> {
  const { createCanvas } = await import("@napi-rs/canvas");
  const make = (w: number, h: number) => createCanvas(w, h);
  const natural = page.getViewport({ scale: 1 });
  // A page drawn enormous (a scanned plan) is read at a lower resolution.
  const scale = Math.min(PX, 5000 / Math.max(natural.width, natural.height));
  const viewport = page.getViewport({ scale });
  const drawn = make(Math.ceil(viewport.width), Math.ceil(viewport.height));
  await page.render({ canvas: drawn as never, viewport, background: "white" }).promise;

  const read = (turn: number) => readPicture(turn ? turned(drawn, turn, make) : drawn, scale, reader.worker, make);
  reader.turn ??= await turnOf(drawn, reader.worker, make);
  const first = await read(reader.turn);
  if (first.confidence >= UNCLEAR) return first;
  // Unlike the pages before it: perhaps this one was fed in another way round.
  const turn = await turnOf(drawn, reader.worker, make);
  if (turn === reader.turn) return first;
  const again = await read(turn);
  return again.confidence > first.confidence ? again : first;
}

// Which way to turn the page to stand it up: whichever reads best at half size.
async function turnOf(page: Canvas, worker: Worker, make: Make): Promise<number> {
  const half = make(page.width >> 1, page.height >> 1);
  half.getContext("2d").drawImage(page, 0, 0, half.width, half.height);
  await worker.setParameters({ tessedit_pageseg_mode: "3" as PSM });
  let [best, top] = [0, 0];
  for (const turn of [0, 90, -90, 180]) {
    const { data } = await worker.recognize((turn ? turned(half, turn, make) : half).toBuffer("image/png"), {}, { blocks: true, text: false });
    // Real words, and lying flat: the engine can read a sideways one too, but
    // its place on the page is then no use.
    const words = (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines).flatMap((l) => l.words);
    const sure = words.filter((w) => w.confidence > 80 && /^\p{L}{4,}/u.test(w.text) && w.bbox.x1 - w.bbox.x0 > (w.bbox.y1 - w.bbox.y0) * 1.2).length;
    if (sure > top) [best, top] = [turn, sure];
    if (sure > 15 && sure > words.length * 0.4) break;
  }
  return best;
}

async function readPicture(picture: Canvas, scale: number, reader: Worker, make: Make): Promise<ScannedPage & { confidence: number }> {
  let grey = greyOf(picture);
  const tilt = tiltOf(grey);
  if (Math.abs(tilt) >= 0.05) {
    picture = turned(picture, -tilt, make);
    grey = greyOf(picture);
  }
  const { w, h } = grey;
  const lines = linesIn(grey);
  // Read without the ruled lines, which otherwise come out as | and _.
  const clean = make(w, h);
  const g = clean.getContext("2d");
  g.drawImage(picture, 0, 0);
  g.fillStyle = "white";
  for (const r of lines.thinAcross) g.fillRect(r.from - 2, r.first - 1, r.to - r.from + 4, r.last - r.first + 3);
  for (const r of lines.thinDown) g.fillRect(r.first - 1, r.from - 2, r.last - r.first + 3, r.to - r.from + 4);

  // Shaded cells are read as black on white, whichever way round they are.
  for (const b of lines.blocks) {
    const area = g.getImageData(b.from, b.first, b.to - b.from, b.last - b.first + 1);
    const shades = new Uint32Array(256);
    for (let i = 0; i < area.data.length; i += 4) shades[area.data[i + 1]]++;
    const shade = shades.indexOf(Math.max(...shades));
    const count = (from: number, to: number) => shades.slice(Math.max(0, from), Math.max(0, to)).reduce((n, v) => n + v, 0);
    const pale = count(shade + 45, 256) > count(0, shade - 45);
    for (let i = 0; i < area.data.length; i += 4) {
      const v = area.data[i + 1];
      const out = pale ? ((255 - v) * 255) / (255 - shade || 1) : (v * 255) / (shade || 1);
      area.data[i] = area.data[i + 1] = area.data[i + 2] = Math.min(255, out);
    }
    g.putImageData(area, b.from, b.first);
  }

  type ReadLine = RecognizeResult["data"]["blocks"] extends (infer B)[] | null ? (B extends { paragraphs: { lines: (infer L)[] }[] } ? L : never) : never;
  const found: { line: ReadLine; dx: number; dy: number; inTable: boolean }[] = [];
  const recognise = async (canvas: Canvas, dx: number, dy: number, mode: "3" | "6" | "7") => {
    await reader.setParameters({ tessedit_pageseg_mode: mode as PSM });
    const { data } = await reader.recognize(canvas.toBuffer("image/png"), {}, { blocks: true, text: false });
    for (const line of (data.blocks ?? []).flatMap((b) => b.paragraphs).flatMap((p) => p.lines)) found.push({ line, dx, dy, inTable: mode !== "3" });
  };
  // Where the writing in a column starts and ends.
  const cleaned = greyOf(clean);
  g.fillStyle = "white";
  const inkAcross = (x0: number, x1: number, y0: number, y1: number): [number, number] | null => {
    const dark = new Uint16Array(w);
    for (let y = Math.max(0, y0); y < Math.min(h, y1); y++) {
      let row = 0;
      for (let x = x0; x < x1; x++) if (cleaned.px[y * w + x] < FAINT) row++;
      // What's left of a line at the edge of some shading.
      if (row > (x1 - x0) * 0.7) {
        g.fillRect(x0, y, x1 - x0, 1);
        continue;
      }
      for (let x = x0; x < x1; x++) if (cleaned.px[y * w + x] < DARK) dark[x]++;
    }
    let [from, to] = [x1, x0];
    for (let x = x0; x < x1; x++) if (dark[x] > 1) [from, to] = [Math.min(from, x), x];
    return to - from > 4 ? [Math.max(x0, from - 6), Math.min(x1, to + 7)] : null;
  };
  for (const box of columnsOf(lines.across, lines.down, inkAcross)) {
    const [x, y, cw, ch] = [box.x, Math.round(box.y), box.w, Math.round(box.h)];
    if (ch < 20) continue;
    // With a margin: letters against the edge of the picture are missed.
    const column = make(cw + 40, ch + 40);
    const c = column.getContext("2d");
    c.fillStyle = "white";
    c.fillRect(0, 0, cw + 40, ch + 40);
    c.drawImage(clean, x, y, cw, ch, 20, 20, cw, ch);
    g.fillRect(x, y, cw, ch);
    // Nothing in it: don't ask.
    if (!hasInk(greyOf(column))) continue;
    await recognise(column, x - 20, y - 20, box.narrow && ch < 0.5 * DPI ? "7" : "6");
  }
  await recognise(clean, 0, 0, "3");
  // A bullet's dot before a line, which the engine often leaves out as a speck.
  const dotBefore = (x: number, top: number, bottom: number): number | null => {
    let [left, right, high, low, ink] = [w, 0, h, 0, 0];
    for (let y = Math.max(0, top); y < Math.min(h, bottom); y++) {
      for (let i = Math.max(0, x - Math.round(0.4 * DPI)); i < x - 0.05 * DPI; i++) {
        if (grey.px[y * w + i] >= DARK) continue;
        [left, right, high, low] = [Math.min(left, i), Math.max(right, i), Math.min(high, y), Math.max(low, y)];
        ink++;
      }
    }
    const [across, tall] = [right - left + 1, low - high + 1];
    const round = across >= 5 && tall >= 5 && Math.max(across, tall) < 0.1 * DPI && Math.max(across, tall) < Math.min(across, tall) * 1.5;
    return round && ink > across * tall * 0.5 ? left : null;
  };

  const words: Word[] = [];
  const read: { words: Word[]; ink: number; letters: number; inTable: boolean }[] = [];
  let [sure, letters] = [0, 0];
  for (const { line, dx, dy, inTable } of found) {
    const { x0, y0, x1, y1 } = line.baseline;
    const kept: Word[] = [];
    let [ink, area] = [0, 0];
    for (const word of line.words) {
      const bbox = { x0: word.bbox.x0 + dx, x1: word.bbox.x1 + dx, y0: Math.max(0, word.bbox.y0 + dy), y1: word.bbox.y1 + dy };
      let text = word.text.trim();
      // A bullet comes out as whatever it looks like most.
      const lone = kept.length === 0 && /^([^\p{L}\p{N}(|[\]{}!\\/]|[eo])$/u.test(text) && line.words.length > 1;
      if (lone) text = "•";
      else if (text === "|" && !inTable && kept.length > 0 && word.confidence > 80) text = "|";
      else if (!text || (word.confidence < 25 && !/^[\p{L}\p{N}]{3,}/u.test(text)) || (word.confidence < 50 && /^\p{L}{1,2}[^\p{L}\p{N}]*$/u.test(text)) || /^[|_~=.,:;'"`‘’“”\\()[\]{}<>«»]+$/.test(text)) continue;
      sure += word.confidence * text.length;
      letters += text.length;
      for (let y = bbox.y0; y < bbox.y1; y++) for (let x = bbox.x0; x < bbox.x1; x++) if (grey.px[y * w + x] < DARK) ink++;
      area += (bbox.x1 - bbox.x0) * line.rowAttributes.rowHeight;
      kept.push({
        // "AT/]W" is AT/JW, "SPSO2" and "SPSO02" are SPS02.
        text: text.replace(/^["'“”‘’]+(?=\p{L}+\.?$)/u, "").replace(/\](?=\p{Lu})/gu, "J").replace(/(?<=\p{L})\|(?=\p{L})/gu, "l").replace(/(?<=\p{Lu}{2})O(?=0\d)|(?<=\p{Lu}{2}0)O(?=\d)/gu, "").replace(/(?<=\p{Lu}{2})O(?=\d\b)/gu, "0"),
        x: bbox.x0 / scale,
        y: (h - (x1 > x0 ? y0 + dy + ((word.bbox.x0 - x0) / (x1 - x0)) * (y1 - y0) : bbox.y1)) / scale,
        width: (bbox.x1 - bbox.x0) / scale,
        size: (line.rowAttributes.rowHeight * 1.08) / scale, // the letters are a little shorter than the type size
      });
    }
    // A bullet read with a speck beside it.
    const dotAt = kept.findIndex((k) => /^[^\p{L}\p{N}]*•$/u.test(k.text) || /^\p{L}{1,2}•$/u.test(k.text));
    if (dotAt === 0) kept[0].text = "•";
    if (!kept.length || (kept.length === 1 && kept[0].text === "•")) continue;
    if (!inTable && kept[0].text !== "•") {
      const dot = dotBefore(Math.round(kept[0].x * scale), line.bbox.y0 + dy, line.bbox.y1 + dy);
      if (dot !== null) kept.unshift({ ...kept[0], text: "•", x: dot / scale, width: 0.05 * 72 });
    }
    read.push({ inTable, words: kept, ink: ink / Math.max(area, 1), letters: kept.reduce((n, k) => n + k.text.length, 0) });
    words.push(...kept);
  }
  // Letter heights and thickness are measured from the picture, so they
  // waver from line to line: only what's clearly bigger or bolder counts.
  const usual = (of: (l: (typeof read)[number]) => number) => middle(read.flatMap((l) => Array<number>(l.letters).fill(of(l))));
  const [size, ink] = [usual((l) => l.words[0].size), usual((l) => l.ink)];
  // Numbered section headings ("3.1 Site access") are short, sit one under
  // another and have something written between them, unlike a numbered list.
  // Coloured ones needn't look bold.
  const heading = (l: (typeof read)[number]) => {
    const n = l.inTable ? null : /^\d{1,2}(\.\d{1,2})?\.?$/.exec(l.words[0].text);
    return n && l.words.length > 1 && l.words.length < 14 && !/[.;,]$/.test(l.words[l.words.length - 1].text) ? { at: l.words[0].x, deep: !!n[1] } : null;
  };
  const numbered = read.flatMap((l) => {
    const n = heading(l);
    return n ? [{ ...n, l }] : [];
  });
  const headings = new Set(
    numbered
      .filter((a) => {
        const like = numbered.filter((b) => b.deep === a.deep && Math.abs(b.at - a.at) < 6);
        if (like.some((b) => b.l.ink > ink * 1.3)) return true;
        const places = like.map((b) => read.indexOf(b.l));
        return like.length > 1 && places.every((n, i) => i === 0 || n - places[i - 1] > 1) && (a.deep || a.l.words[0].size > size * 1.05);
      })
      .map((a) => a.l)
  );
  const big: number[] = [];
  for (const l of read) {
    const bold = headings.has(l) || (l.letters >= 4 && l.ink > ink * 1.3);
    let own = 0;
    if (!l.inTable && l.words[0].size > size * (l.letters < 6 ? 1.5 : 1.1)) {
      // Two lines of one heading are the same size.
      own = big.find((b) => Math.abs(b - l.words[0].size) < b * 0.12) ?? Math.max(l.words[0].size, size * 1.2);
      big.push(own);
    }
    for (const word of l.words) {
      word.bold = bold;
      word.size = own || size;
    }
  }
  const points = (segs: Line[], down: boolean): Seg[] =>
    segs.map((s) => (down ? { from: (h - s.to) / scale, to: (h - s.from) / scale, at: s.at / scale } : { from: s.from / scale, to: s.to / scale, at: (h - s.at) / scale }));
  return { words, across: points(lines.across, false), down: points(lines.down, true), confidence: letters ? sure / letters : 0 };
}
