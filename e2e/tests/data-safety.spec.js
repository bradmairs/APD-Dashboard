import { test, expect } from "@playwright/test";
import { as, check, client, dialog, login, open } from "./helpers.js";

test("a deleted project comes back complete", async () => {
  const admin = await as("admin");
  // The demo project with something in every register.
  const project = (await admin("GET", "/api/projects")).j.find((p) => p.name.startsWith("Lakeside"));
  const lists = [
    "tasks", "milestones", "cashflow", "site-visits", "variations", "risks", "action-items", "stakeholders", "permits", "sqe",
    "defects", "payment-claims", "rfis", "documents", "contracts", "meeting-minutes", "tender-packages", "reports", "attachments",
  ];
  const everything = async () => {
    const out = {};
    for (const l of lists) {
      const rows = (await admin("GET", `/api/projects/${project.id}/${l}`)).j;
      // Relinking a record counts as a change to it.
      out[l] = JSON.parse(JSON.stringify(rows, (k, v) => (k === "updatedAt" ? undefined : v))).sort?.((a, b) => (a.id < b.id ? -1 : 1)) ?? rows;
    }
    return out;
  };
  const before = await everything();
  expect((await admin("DELETE", `/api/projects/${project.id}`)).s).toBe(204);
  check("gone", (await admin("GET", `/api/projects/${project.id}`)).s === 404);
  const restored = await admin("POST", `/api/recycle-bin/${project.id}/restore`);
  expect(restored.s, JSON.stringify(restored.j)).toBe(200);
  expect(await everything()).toEqual(before);
  check("only once", (await admin("POST", `/api/recycle-bin/${project.id}/restore`)).s === 404);
});

test("recycle bin: files, links, and who may restore", async () => {
  const a = await as("a.nguyen");
  const s = await as("s.patel");
  const admin = await as("admin");
  const F = (await a("POST", "/api/projects", { name: "E2E bin", status: "CONSTRUCTION" })).j.id;
  const rfi = (await a("POST", `/api/projects/${F}/rfis`, { rfiNumber: "R1", subject: "Bin", question: "?", dateRaised: "2026-12-01" })).j;
  const form = new FormData();
  form.append("rfiId", rfi.id);
  form.append("file", new Blob(["drawing"], { type: "application/pdf" }), "drawing.pdf");
  const file = (await a("POST", `/api/projects/${F}/attachments`, form)).j;
  const meeting = (await a("POST", `/api/projects/${F}/meeting-minutes`, { meetingDate: "2026-12-01", title: "M" })).j;
  const task = (await a("POST", `/api/projects/${F}/tasks`, { title: "From the meeting", meetingMinutesId: meeting.id })).j;

  await a("DELETE", `/api/rfis/${rfi.id}`);
  await a("DELETE", `/api/meeting-minutes/${meeting.id}`);
  check("anyone in the team can restore a register item", (await s("POST", `/api/recycle-bin/${rfi.id}/restore`)).s === 200);
  check("its file is back", (await a("GET", `/api/attachments/${file.id}/download`)).j === "drawing");
  await a("POST", `/api/recycle-bin/${meeting.id}/restore`);
  check("the task is linked to its meeting again", (await a("GET", `/api/projects/${F}/tasks`)).j.find((t) => t.id === task.id).meetingMinutesId === meeting.id);

  await a("DELETE", `/api/tasks/${task.id}`);
  await a("DELETE", `/api/projects/${F}`);
  const orphan = await a("POST", `/api/recycle-bin/${task.id}/restore`);
  check("an item needs its project", orphan.s === 409 && /project/.test(orphan.j.error), orphan);
  check("others don't see your deleted project", !(await s("GET", "/api/recycle-bin")).j.items.some((i) => i.label === "E2E bin"));
  check("others can't restore it", (await s("POST", `/api/recycle-bin/${F}/restore`)).s === 404);
  check("members can't delete for good", (await a("DELETE", `/api/recycle-bin/${F}`)).s === 403);
  check("admins can", (await admin("DELETE", `/api/recycle-bin/${F}`)).s === 204);
  check("and what was in it goes too", (await a("POST", `/api/recycle-bin/${task.id}/restore`)).s === 404);
});

test("a locked section's deleted records stay hidden", async () => {
  const a = await as("a.nguyen");
  const s = await as("s.patel");
  const F = (await a("POST", "/api/projects", { name: "E2E bin lock", status: "TENDER" })).j.id;
  const t = (await a("POST", `/api/projects/${F}/tender-packages`, { title: "Hidden package" })).j;
  await a("DELETE", `/api/tender-packages/${t.id}`);
  await a("PUT", `/api/projects/${F}/locks/procurement`, { password: "secret1" });
  check("not listed", !JSON.stringify((await s("GET", "/api/recycle-bin")).j).includes("Hidden package"));
  check("not restorable", (await s("POST", `/api/recycle-bin/${t.id}/restore`)).s === 404);
  await a("DELETE", `/api/projects/${F}`);
});

test("changing a password signs out other devices", async () => {
  const admin = await as("admin");
  const email = `devices${Date.now()}@example.com`;
  const user = (await admin("POST", "/api/users", { name: "Two Devices", email, password: "FirstPass1", role: "MEMBER" })).j;
  const phone = client(await login(email, "FirstPass1"));
  const laptop = client(await login(email, "FirstPass1"));
  const changed = await laptop("POST", "/api/auth/change-password", { currentPassword: "FirstPass1", newPassword: "SecondPass2" });
  check("changed", changed.s === 204);
  check("the phone is signed out", (await phone("GET", "/api/projects")).s === 401);
  const fresh = client(changed.headers.getSetCookie()[0].split(";")[0]);
  check("this device stays signed in", (await fresh("GET", "/api/projects")).s === 200);
  await admin("DELETE", `/api/users/${user.id}`);
});

test("two people editing the same risk", async ({ browser }) => {
  const a = await as("a.nguyen");
  const F = (await a("POST", "/api/projects", { name: "E2E clash", status: "CONSTRUCTION" })).j.id;
  const risk = (await a("POST", `/api/projects/${F}/risks`, { title: "Pump failure", ownerName: "Al", inherentLikelihood: "LIKELY", inherentConsequence: "MAJOR" })).j;
  expect(risk.id, JSON.stringify(risk)).toBeTruthy();
  const now = async () => (await a("GET", `/api/projects/${F}/risks`)).j[0];
  const { context, page } = await open(browser, "s.patel");
  const editAndSave = async (theirs, mine) => {
    await page.goto(`/projects/${F}?tab=quality&section=risks`, { waitUntil: "networkidle" });
    await page.locator("#risks").getByLabel("Edit").first().click();
    await a("PUT", `/api/risks/${risk.id}`, theirs);
    await dialog(page).locator("input").first().fill(mine);
    await dialog(page).locator("button[type=submit]").last().click();
  };

  await editAndSave({ ownerName: "Bo" }, "Pump failure 2");
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  expect(await now()).toMatchObject({ title: "Pump failure 2", ownerName: "Bo" });

  const clash = page.getByRole("alertdialog");
  await editAndSave({ title: "Theirs" }, "Mine");
  await expect(clash).toContainText("A. Nguyen changed this");
  await clash.getByText("Back to the form").click();
  await expect(dialog(page).locator("input").first()).toHaveValue("Mine");
  await dialog(page).locator("button[type=submit]").last().click();
  await clash.getByText("Keep theirs").click();
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  expect((await now()).title).toBe("Theirs");

  await editAndSave({ title: "Theirs again" }, "Mine wins");
  await clash.getByText("Use mine").click();
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  expect((await now()).title).toBe("Mine wins");
  await a("DELETE", `/api/projects/${F}`);
  await context.close();
});

test("the recycle bin page restores", async ({ browser }) => {
  const a = await as("a.nguyen");
  const F = (await a("POST", "/api/projects", { name: "E2E bin page", status: "DESIGN" })).j.id;
  const t = (await a("POST", `/api/projects/${F}/tasks`, { title: "Bring me back" })).j;
  await a("DELETE", `/api/tasks/${t.id}`);
  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto("/recycle-bin");
  await page.getByLabel("Restore Bring me back").click();
  await expect(page.getByRole("status").filter({ hasText: "is back" })).toBeVisible();
  check("restored", (await a("GET", `/api/projects/${F}/tasks`)).j.length === 1);
  expect(problems).toEqual([]);
  await a("DELETE", `/api/projects/${F}`);
  await context.close();
});
