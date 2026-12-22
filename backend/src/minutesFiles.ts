// Reading a minutes file can take seconds a page when it's a scan, longer
// than a web request should be kept open. So a file is read in the
// background and its result kept for a while: whoever asks waits a moment,
// and is told how far it is if it isn't finished. The same file is asked for
// again after a meeting is saved, and then it's ready.

import { createHash } from "crypto";
import fs from "fs";
import path from "path";
import { minutesHtml } from "./minutesReader";

const WAIT = 3000;
const KEEP = 30 * 60_000;
const KEEP_FAILED = 60_000;
const MOST = 20;

export interface Reading {
  key: string;
  page: number;
  pages: number;
  html: Promise<string>;
}

const readings = new Map<string, Reading>();

export async function startReading(file: { path: string } | { buffer: Buffer }, fileName: string): Promise<Reading> {
  const buffer = "path" in file ? await fs.promises.readFile(file.path) : file.buffer;
  const key = createHash("sha256").update(path.extname(fileName).toLowerCase()).update(buffer).digest("hex");
  const known = readings.get(key);
  if (known) return known;
  const reading: Reading = { key, page: 0, pages: 0, html: Promise.resolve("") };
  reading.html = minutesHtml(buffer, fileName, (page, pages) => Object.assign(reading, { page, pages }));
  readings.set(key, reading);
  const forgetIn = (ms: number) => void setTimeout(() => readings.delete(key), ms).unref();
  reading.html.then(
    () => forgetIn(KEEP),
    () => forgetIn(KEEP_FAILED)
  );
  if (readings.size > MOST) readings.delete(readings.keys().next().value!);
  return reading;
}

export const findReading = (key: string) => readings.get(key);

export interface StillReading {
  reading: string;
  page: number;
  pages: number;
}

// The document, or how far it is if it needs longer.
export async function waitForReading(reading: Reading, wait = WAIT): Promise<{ html: string } | StillReading> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<null>((resolve) => (timer = setTimeout(() => resolve(null), wait)));
  try {
    const html = await Promise.race([reading.html, late]);
    return html === null ? { reading: reading.key, page: reading.page, pages: reading.pages } : { html };
  } finally {
    clearTimeout(timer);
  }
}
