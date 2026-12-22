import { execFileSync } from "node:child_process";
import { test, expect } from "@playwright/test";
import { env } from "../playwright.config.js";
import { API, as, check } from "./helpers.js";

const restoreTool = (...args) =>
  execFileSync("node", ["dist/restoreBackup.js", ...args], { cwd: "../backend", env: { ...process.env, ...env }, encoding: "utf8" });
// The server is still running here (the restore script stops it), so wait for
// it to replace every connection the swap cut off, not just the first.
const healthy = () =>
  expect
    .poll(async () => (await Promise.all(Array.from({ length: 30 }, () => fetch(`${API}/api/health`).then((r) => r.ok, () => false)))).every(Boolean), { timeout: 30_000 })
    .toBe(true);

test("back up, restore, and undo the restore", async () => {
  const admin = await as("admin");
  const add = async (name) => (await admin("POST", "/api/projects", { name, status: "DESIGN" })).j.id;
  const names = async () => (await admin("GET", "/api/projects")).j.map((p) => p.name);

  const BEFORE = `E2E before backup ${Date.now()}`;
  const AFTER = `E2E after backup ${Date.now()}`;
  const kept = await add(BEFORE);
  const form = new FormData();
  form.append("file", new Blob(["kept safe"], { type: "text/plain" }), "note.txt");
  const file = (await admin("POST", `/api/projects/${kept}/attachments`, form)).j.id;
  const state = (await admin("POST", "/api/admin/settings/backups")).j;
  expect(state.lastError).toBe(null);
  const { name } = state.backups[0];
  const later = await add(AFTER);
  await admin("DELETE", `/api/projects/${kept}`);
  await admin("DELETE", `/api/recycle-bin/${kept}`); // and its files with it

  expect(() => restoreTool("restore", "nope.dump")).toThrow();
  check("listed", restoreTool("list").includes(name));
  restoreTool("restore", name);
  await healthy();
  let now = await names();
  check("what was there is back", now.includes(BEFORE));
  check("what came later isn't", !now.includes(AFTER));
  check("with its files", (await admin("GET", `/api/attachments/${file}/download`)).j === "kept safe");

  restoreTool("undo");
  await healthy();
  now = await names();
  check("undo brings the later ones back", now.includes(AFTER) && !now.includes(BEFORE));
  check("members can't", (await (await as("a.nguyen"))("POST", "/api/admin/settings/backups")).s === 403);
  await admin("DELETE", `/api/projects/${later}`);
});
