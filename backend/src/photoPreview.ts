import fs from "fs/promises";
import type { Response } from "express";

// Small copies of photos for the grids and the map, so a page of site
// photos doesn't download every full-size one. Made the first time each is
// asked for (or straight after an upload) and kept beside the original.
// They can always be made again, so backups leave them out.
const SUFFIX = ".preview.webp";
const LONGEST_SIDE = 480;

export const previewPath = (original: string) => original + SUFFIX;
export const isPreview = (file: string) => file.endsWith(SUFFIX) || file.endsWith(`${SUFFIX}.part`);

// A camera photo takes about 100 MB of memory to shrink, and a grid asks
// for dozens at once: a few at a time.
const AT_ONCE = 2;
let running = 0;
const waiting: (() => void)[] = [];
const making = new Map<string, Promise<void>>();

async function inTurn(work: () => Promise<void>) {
  if (running >= AT_ONCE) await new Promise<void>((go) => waiting.push(go));
  else running++;
  try {
    await work();
  } finally {
    const next = waiting.shift();
    if (next) next();
    else running--;
  }
}

function make(original: string): Promise<void> {
  const already = making.get(original);
  if (already) return already;
  const to = previewPath(original);
  const part = `${to}.part`;
  const job = inTurn(async () => {
    try {
      // Loaded here, not at the top: on a computer it can't run on, photos are
      // sent full size as before and everything else still works.
      const { default: sharp } = await import("sharp");
      // autoOrient: phones store portrait photos sideways with a note to turn them.
      await sharp(original, { autoOrient: true })
        .resize(LONGEST_SIDE, LONGEST_SIDE, { fit: "outside", withoutEnlargement: true })
        .webp({ quality: 72 })
        .toFile(part);
      await fs.rename(part, to);
    } catch (err) {
      await fs.rm(part, { force: true }).catch(() => {});
      throw err;
    }
  }).finally(() => making.delete(original));
  making.set(original, job);
  return job;
}

// The preview's path, or null when one can't be made (a damaged photo, a
// full disk): the original is sent instead.
export async function photoPreview(original: string): Promise<string | null> {
  const to = previewPath(original);
  try {
    await fs.access(to).catch(() => make(original));
    return to;
  } catch (err) {
    console.warn("No preview made:", err instanceof Error ? err.message : err);
    return null;
  }
}

export async function sendPreview(res: Response, original: string, mimeType: string) {
  const preview = await photoPreview(original);
  res.set("Cache-Control", "private, max-age=86400");
  res.type(preview ? "image/webp" : mimeType);
  res.sendFile(preview ?? original, { cacheControl: false }, (err) => {
    if (err && !res.headersSent) {
      res.removeHeader("Cache-Control");
      res.status(404).json({ error: "File not found on disk" });
    }
  });
}
