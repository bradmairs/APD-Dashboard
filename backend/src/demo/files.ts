import crypto from "crypto";
import fs from "fs";
import path from "path";
import zlib from "zlib";
import { projectUploadDir } from "../upload";

// Small, real files for the demo's attachments and site photos, made on the
// fly so the repo carries no binaries: a "photo" (a sky-and-ground PNG
// with a few shapes) and a one-page PDF with a title block.

function crc32(buf: Buffer): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

type Rgb = [number, number, number];
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => Math.round(a[i] + (b[i] - a[i]) * t)) as Rgb;

// A 480x320 site "photo": sky, horizon, ground, and a tank or building.
export function demoPhotoPng(seed: number): Buffer {
  const w = 480;
  const h = 320;
  const skyTop: Rgb = [120, 170, 215];
  const skyLow: Rgb = [200, 222, 238];
  const ground: Rgb = seed % 2 ? [148, 132, 96] : [116, 140, 88];
  const groundFar: Rgb = mix(ground, [190, 190, 170], 0.4);
  const structure: Rgb = seed % 3 === 0 ? [176, 180, 186] : seed % 3 === 1 ? [140, 150, 160] : [200, 196, 184];
  const horizon = Math.round(h * (0.52 + (seed % 5) * 0.02));
  const cx = 120 + ((seed * 67) % 240);
  const rows: Buffer[] = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) {
      let c: Rgb;
      if (y < horizon) c = mix(skyTop, skyLow, y / horizon);
      else c = mix(groundFar, ground, (y - horizon) / (h - horizon));
      // A round tank (or a block) sitting on the horizon.
      const inTank = seed % 2 === 0
        ? Math.abs(x - cx) < 70 && y > horizon - 80 && y < horizon + 10
        : Math.abs(x - cx) < 90 && y > horizon - 55 && y < horizon + 6;
      if (inTank) c = mix(structure, [90, 96, 104], (x - cx + 90) / 260);
      // Pipe along the ground.
      if (Math.abs(y - (horizon + 40)) < 4 && x > 20 && x < w - 20) c = [70, 90, 120];
      row[1 + x * 3] = c[0];
      row[2 + x * 3] = c[1];
      row[3 + x * 3] = c[2];
    }
    rows.push(row);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const pdfText = (s: string) => s.replace(/[\\()]/g, (m) => `\\${m}`);

// A one-page A4 PDF with a heading and a few lines, marked as demo data.
export function demoPdf(title: string, lines: string[]): Buffer {
  const text = [
    "BT /F1 18 Tf 56 770 Td (" + pdfText(title) + ") Tj ET",
    "BT /F1 10 Tf 56 748 Td (Demo document - APD Project Management Dashboard) Tj ET",
    ...lines.map((l, i) => `BT /F1 11 Tf 56 ${712 - i * 18} Td (${pdfText(l)}) Tj ET`),
    "0.6 w 50 60 495 730 re S",
  ].join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

// Writes a file into the project's upload folder; returns what the
// Attachment / SiteVisitPhoto rows need.
// (Site visit photos go in their visit's own folder: pass it as `dir`.)
export function writeDemoFile(projectId: string, ext: string, data: Buffer, dir = projectUploadDir(projectId)) {
  fs.mkdirSync(dir, { recursive: true });
  const storedFilename = `${crypto.randomUUID()}${ext}`;
  fs.writeFileSync(path.join(dir, storedFilename), data);
  return { storedFilename, size: data.length };
}
