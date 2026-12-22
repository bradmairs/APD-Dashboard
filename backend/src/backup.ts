import { execFile } from "child_process";
import fs from "fs/promises";
import path from "path";
import { promisify } from "util";
import { prisma } from "./prisma";
import { isPreview } from "./photoPreview";
import { UPLOAD_DIR } from "./upload";

// Nightly backups. Each one is a dump of the database (backups/database/) and
// any new files copied to backups/files/. Uploaded files never change once
// saved, so copying only the new ones keeps this quick however many there
// are. scripts/restore-backup.sh puts one back.

export const BACKUP_DIR = path.resolve(process.env.BACKUP_PATH || path.join(__dirname, "../backups"));
const DUMPS = path.join(BACKUP_DIR, "database");
const FILES = path.join(BACKUP_DIR, "files");
const MISSING = path.join(BACKUP_DIR, "deleted-files.json");
const KEEP_DAYS = 30;
const KEEP_MONTHS = 12;
const SETTING = "backups";
const DAY = 86_400_000;

const run = promisify(execFile);

export interface BackupStatus {
  lastSuccess: string | null;
  lastError: { at: string; message: string } | null;
}

const NAME = /^apd-(\d{4})-(\d{2})-(\d{2})-(\d{2})(\d{2})(\d{2})\.dump$/;

// Which dumps to delete: keeps every one from the last 30 days, then the
// first of each month for a year.
export function expired(names: string[], now: Date): string[] {
  const dumps = names.filter((n) => NAME.test(n)).sort();
  const firstOfMonth = new Set<string>();
  return dumps.filter((name) => {
    const [, y, m, d] = NAME.exec(name)!;
    const age = (now.getTime() - Date.UTC(+y, +m - 1, +d)) / DAY;
    const first = !firstOfMonth.has(y + m);
    firstOfMonth.add(y + m);
    return age > KEEP_DAYS && !(first && age <= KEEP_MONTHS * 31);
  });
}

async function readStatus(): Promise<BackupStatus> {
  const row = await prisma.appSetting.findUnique({ where: { key: SETTING } });
  return { lastSuccess: null, lastError: null, ...((row?.value ?? {}) as Partial<BackupStatus>) };
}

async function saveStatus(value: BackupStatus) {
  const v = value as unknown as object;
  await prisma.appSetting.upsert({ where: { key: SETTING }, create: { key: SETTING, value: v }, update: { value: v } });
}

export async function backupStatus() {
  const names = (await fs.readdir(DUMPS).catch(() => [])).filter((n) => NAME.test(n)).sort().reverse();
  const backups = await Promise.all(
    names.map(async (name) => {
      const [, y, m, d, h, min, s] = NAME.exec(name)!;
      return { name, at: new Date(Date.UTC(+y, +m - 1, +d, +h, +min, +s)), size: (await fs.stat(path.join(DUMPS, name))).size };
    })
  );
  return { ...(await readStatus()), running: !!running, backups };
}

let running: Promise<void> | null = null;

// Only one at a time: a second call waits for the one under way.
export function backUp(): Promise<void> {
  running ??= doBackup().finally(() => (running = null));
  return running;
}

async function doBackup() {
  const now = new Date();
  try {
    await fs.mkdir(DUMPS, { recursive: true });
    await fs.mkdir(FILES, { recursive: true });
    const name = `apd-${now.toISOString().slice(0, 10)}-${now.toISOString().slice(11, 19).replace(/:/g, "")}.dump`;
    // The password goes in the environment, not on the command line, where
    // other programs could read it. pg_dump doesn't know Prisma's ?schema=.
    const url = new URL(process.env.DATABASE_URL!);
    const password = decodeURIComponent(url.password);
    url.password = "";
    url.search = "";
    // Written under another name first, so a half-finished one is never
    // mistaken for a backup.
    const part = path.join(DUMPS, `${name}.part`);
    // The database goes first: every file it mentions already exists, so
    // the copy that follows can't miss one.
    await run("pg_dump", ["--format=custom", "--no-owner", "--file", part, url.toString()], { env: { ...process.env, PGPASSWORD: password } });
    await run("pg_restore", ["--list", part], { maxBuffer: 64 * 1024 * 1024 }); // readable?
    await copyNewFiles(now);
    await fs.rename(part, path.join(DUMPS, name));
    for (const old of expired(await fs.readdir(DUMPS), now)) await fs.rm(path.join(DUMPS, old));
    await saveStatus({ lastSuccess: now.toISOString(), lastError: null });
  } catch (err) {
    console.error("Backup failed:", err);
    await saveStatus({ ...(await readStatus()), lastError: { at: now.toISOString(), message: explain(err) } });
    throw err;
  } finally {
    for (const f of await fs.readdir(DUMPS).catch(() => [])) if (f.endsWith(".part")) await fs.rm(path.join(DUMPS, f), { force: true });
  }
}

function explain(err: unknown): string {
  const e = err as { code?: string; stderr?: string };
  if (e.code === "ENOENT") return "The backup program isn't installed on the server.";
  if (e.code === "ENOSPC" || /No space left/.test(e.stderr ?? "")) return "The disk is full.";
  if (e.code === "EACCES" || e.code === "EROFS" || /Permission denied/.test(e.stderr ?? "")) return "The backup folder can't be written to.";
  if (/version mismatch/.test(e.stderr ?? "")) return "The backup program is older than the database.";
  return "The server log has the details.";
}

async function listFiles(dir: string, base = dir): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch((e) => {
    if (e.code === "ENOENT") return [];
    throw e;
  });
  const found = await Promise.all(
    entries.map((e) => (e.isDirectory() ? listFiles(path.join(dir, e.name), base) : [path.relative(base, path.join(dir, e.name))]))
  );
  return found.flat();
}

async function copyNewFiles(now: Date) {
  const [all, kept] = await Promise.all([listFiles(UPLOAD_DIR), listFiles(FILES)]);
  // Previews are made again when needed.
  const live = all.filter((f) => !isPreview(f));
  const have = new Set(kept);
  for (const f of live) {
    if (have.has(f)) continue;
    const to = path.join(FILES, f);
    await fs.mkdir(path.dirname(to), { recursive: true });
    try {
      await fs.copyFile(path.join(UPLOAD_DIR, f), `${to}.part`);
      await fs.rename(`${to}.part`, to);
    } catch (err) {
      // Deleted while this was running.
      if ((err as { code?: string }).code !== "ENOENT") throw err;
    }
  }
  // A deleted file stays as long as any backup that may still mention it.
  const since: Record<string, string> = JSON.parse(await fs.readFile(MISSING, "utf8").catch(() => "{}"));
  const there = new Set(live);
  const missing: Record<string, string> = {};
  for (const f of kept) {
    if (there.has(f)) continue;
    const from = since[f] ?? now.toISOString();
    if (now.getTime() - new Date(from).getTime() > (KEEP_MONTHS * 31 + KEEP_DAYS) * DAY) await fs.rm(path.join(FILES, f), { force: true });
    else missing[f] = from;
  }
  await fs.writeFile(MISSING, JSON.stringify(missing));
}
