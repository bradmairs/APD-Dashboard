import { execFile } from "child_process";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { promisify } from "util";

// Puts a backup back. Run through scripts/restore-backup.sh, which stops the
// dashboard first:
//   node dist/restoreBackup.js list
//   node dist/restoreBackup.js restore <file>
//   node dist/restoreBackup.js undo
//
// The backup is loaded into a new database, which only then takes the live
// one's place, so a backup that won't load changes nothing. The database it
// replaces is kept as <name>_before_restore, for undo.

const BACKUPS = path.resolve(process.env.BACKUP_PATH || path.join(__dirname, "../backups"));
const UPLOADS = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "../uploads"));
const run = promisify(execFile);

const url = new URL(process.env.DATABASE_URL!);
const env = { ...process.env, PGPASSWORD: decodeURIComponent(url.password), PGCONNECT_TIMEOUT: "20" };
const live = url.pathname.slice(1);
const loading = `${live}_restoring`;
const before = `${live}_before_restore`;
const swap = `${live}_swapping`;
const connect = (db: string) => {
  const u = new URL(url);
  u.password = "";
  u.search = "";
  u.pathname = `/${db}`;
  return u.toString();
};
const q = (name: string) => `"${name.replace(/"/g, '""')}"`;
const sql = (...commands: string[]) =>
  run("psql", ["-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1", "-d", connect("postgres"), ...commands.flatMap((c) => ["-c", c])], { env });
const exists = async (db: string) =>
  (await sql(`SELECT 1 FROM pg_database WHERE datname = '${db.replace(/'/g, "''")}'`)).stdout.trim() === "1";
const disconnect = `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname IN ('${live}', '${before}') AND pid <> pg_backend_pid()`;

async function main() {
  const [action, name] = process.argv.slice(2);
  if (action === "list") {
    const dumps = (await fs.readdir(path.join(BACKUPS, "database")).catch(() => [])).filter((n) => n.endsWith(".dump")).sort();
    console.log(dumps.length ? dumps.join("\n") : "There are no backups yet.");
  } else if (action === "restore" && name) {
    const dump = path.join(BACKUPS, "database", path.basename(name));
    await fs.access(dump).catch(() => {
      throw new Error(`There's no backup called ${name}.`);
    });
    await sql(`DROP DATABASE IF EXISTS ${q(loading)}`);
    await sql(`CREATE DATABASE ${q(loading)}`);
    // By way of a script, since tools newer than the database (17 and up)
    // start it with a setting that 16 doesn't have.
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), "restore-"));
    try {
      const script = path.join(dir, "restore.sql");
      await run("pg_restore", ["--no-owner", "-f", script, dump]);
      await run("sed", ["-i", "1,/^CREATE /{/^SET transaction_timeout/d;}", script]);
      await run("psql", ["-X", "-q", "-v", "ON_ERROR_STOP=1", "-o", "/dev/null", "-d", connect(loading), "-f", script], { env, maxBuffer: 64 * 1024 * 1024 });
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
    // Files: put back whatever's missing. Nothing is overwritten or removed.
    const files = path.join(BACKUPS, "files");
    await fs.mkdir(files, { recursive: true });
    await fs.cp(files, UPLOADS, { recursive: true, force: false });
    await sql(disconnect);
    await sql(`DROP DATABASE IF EXISTS ${q(before)}`);
    await sql(`ALTER DATABASE ${q(live)} RENAME TO ${q(before)}`);
    await sql(`ALTER DATABASE ${q(loading)} RENAME TO ${q(live)}`);
    console.log(`Restored ${path.basename(dump)}.`);
  } else if (action === "undo") {
    if (!(await exists(before))) throw new Error("There's no restore to undo.");
    await sql(disconnect);
    await sql(`ALTER DATABASE ${q(live)} RENAME TO ${q(swap)}`);
    await sql(`ALTER DATABASE ${q(before)} RENAME TO ${q(live)}`);
    await sql(`ALTER DATABASE ${q(swap)} RENAME TO ${q(before)}`);
    console.log("Back to how it was before the restore.");
  } else {
    throw new Error("Use: list, restore <file>, or undo.");
  }
}

main().catch((err) => {
  console.error((err as { stderr?: string }).stderr || (err as Error).message);
  process.exit(1);
});
