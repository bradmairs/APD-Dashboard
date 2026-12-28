import { createHmac } from "node:crypto";
import { test, expect } from "@playwright/test";
import { API, as, check, client, login, northvale } from "./helpers.js";

// The processes people rely on, driven through the API: who may do what,
// approvals, share links, locks, files, reports.

const newProject = async (call, name, extra = {}) =>
  (await call("POST", "/api/projects", { name, status: "CONSTRUCTION", ...extra })).j;
const whoami = async (call) => (await call("GET", "/api/auth/me")).j;

async function upload(call, project, name, type, { size = 10, ...fields } = {}) {
  const form = new FormData();
  for (const k in fields) form.append(k, fields[k]);
  form.append("file", new Blob([Buffer.alloc(size, 65)], { type }), name);
  return call("POST", `/api/projects/${project}/attachments`, form);
}

function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/[^A-Z2-7]/g, "")].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
  const h = createHmac("sha1", key).update(counter).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
}

test("signed out: nothing opens", async () => {
  const anon = client();
  for (const p of ["projects", "users", "reports/status", "governance/portfolio", "attachments/x/download", "search?q=a", "batch?p=/api/projects", "admin/settings/demo-data"]) {
    check(p, (await anon("GET", `/api/${p}`)).s === 401);
  }
});

test("accounts: roles, passwords and two-step sign-in", async () => {
  const admin = await as("admin");
  const member = await as("a.nguyen");
  const P = await northvale(member);
  check("members can't see users", (await member("GET", "/api/users")).s === 403);
  check("members can't change settings", (await member("PUT", "/api/admin/settings/demo-data", { on: false })).s === 403);

  const email = `viewer${Date.now()}@example.com`;
  const made = await admin("POST", "/api/users", { name: "Vera Viewer", email, password: "ViewPass123", role: "VIEWER" });
  expect(made.s).toBe(201);
  let viewer = client(await login(email, "ViewPass123"));
  check("viewer reads", (await viewer("GET", "/api/projects")).s === 200);
  for (const [method, path] of [["POST", `/api/projects/${P}/tasks`], ["PUT", `/api/projects/${P}`], ["DELETE", `/api/projects/${P}`], ["POST", "/api/comments"], ["POST", "/api/approvals"], ["POST", "/api/share-links"], ["PUT", `/api/governance/projects/${P}/sizing`]]) {
    check(`viewer refused ${method} ${path}`, (await viewer(method, path, { title: "x" })).s === 403);
  }
  await admin("PUT", `/api/users/${made.j.id}`, { role: "MEMBER" });
  const task = await viewer("POST", `/api/projects/${P}/tasks`, { title: "now a member" });
  check("a role change applies straight away", task.s === 201, task);
  await member("DELETE", `/api/tasks/${task.j.id}`);

  check("wrong current password refused", (await viewer("POST", "/api/auth/change-password", { currentPassword: "nope", newPassword: "Another123" })).s >= 400);
  check("password changes", (await viewer("POST", "/api/auth/change-password", { currentPassword: "ViewPass123", newPassword: "Another123" })).s === 204);
  check("old password refused", !(await login(email, "ViewPass123")));
  viewer = client(await login(email, "Another123"));

  const setup = await viewer("POST", "/api/auth/2fa/setup", { password: "Another123" });
  const enabled = await viewer("POST", "/api/auth/2fa/enable", { code: totp(setup.j.secret) });
  check("two-step turns on", enabled.s === 200, enabled);
  const anon = client();
  const { challengeToken, twoFactorRequired } = (await anon("POST", "/api/auth/login", { email, password: "Another123" })).j;
  check("asks for a code", twoFactorRequired === true);
  check("wrong code refused", (await anon("POST", "/api/auth/login/2fa", { challengeToken, code: "000000" })).s === 401);
  const code = enabled.j.recoveryCodes?.[0];
  check("recovery code works", (await anon("POST", "/api/auth/login/2fa", { challengeToken, code })).s === 200);
  check("recovery code works once", (await anon("POST", "/api/auth/login/2fa", { challengeToken, code })).s === 401);
  check("admin resets two-step", (await admin("POST", `/api/users/${made.j.id}/2fa/reset`, {})).s < 300);

  await admin("PUT", `/api/users/${made.j.id}`, { active: false });
  check("deactivated account is out", [401, 403].includes((await viewer("GET", "/api/projects")).s));
  check("admins can't demote themselves", (await admin("PUT", `/api/users/${(await whoami(admin)).id}`, { role: "MEMBER" })).s >= 400);
  check("delete user", (await admin("DELETE", `/api/users/${made.j.id}`)).s < 300);
});

test("projects: who can change them, blank and wrong values", async () => {
  const a = await as("a.nguyen");
  const s = await as("s.patel");
  const F = await newProject(a, "E2E access", { budget: "100.50", startDate: "2026-01-01T00:00:00Z", projectManagerId: (await whoami(a)).id });
  const path = `/api/projects/${F.id}`;
  check("isDemo can't be set", (await a("PUT", path, { isDemo: true })).j.isDemo === false);
  check("bad status", (await a("PUT", path, { status: "NOPE" })).s === 400);
  check("blank name", (await a("PUT", path, { name: "" })).s === 400);
  check("blank new name", (await a("POST", "/api/projects", { name: "  ", status: "DESIGN" })).s === 400);
  check("others can't edit", (await s("PUT", path, { name: "x" })).s === 403);
  check("others can't delete", (await s("DELETE", path)).s === 403);
  check("delete", (await a("DELETE", path)).s === 204);
});

test("recurring tasks, templates and milestone order", async () => {
  const a = await as("a.nguyen");
  const F = (await newProject(a, "E2E planning")).id;
  for (const [due, recurrence, next] of [["2026-01-31", "MONTHLY", "2026-02-28"], ["2026-03-02", "WEEKLY", "2026-03-09"]]) {
    const t = (await a("POST", `/api/projects/${F}/tasks`, { title: recurrence, dueDate: `${due}T00:00:00.000Z`, recurrence })).j;
    await a("PUT", `/api/tasks/${t.id}`, { status: "DONE" });
    const open = (await a("GET", `/api/projects/${F}/tasks`)).j.filter((x) => x.title === recurrence && x.status === "TODO");
    check(recurrence, open.length === 1 && open[0].dueDate.startsWith(next), open);
  }
  check("blank task", (await a("POST", `/api/projects/${F}/tasks`, { title: "" })).s === 400);

  for (const taskActivity of ["A", "B"]) await a("POST", `/api/projects/${F}/milestones`, { taskActivity });
  const order = async () => (await a("GET", `/api/projects/${F}/milestones`)).j;
  await a("POST", `/api/milestones/${(await order())[1].id}/reorder`, { direction: "up" });
  check("milestone moves up", (await order()).map((m) => m.taskActivity).join() === "B,A");

  const template = (await a("POST", "/api/task-templates", { name: "E2E", items: [{ title: "one", dueOffsetDays: 5 }], milestones: ["M1"] })).j;
  check("bad template change refused", (await a("PUT", `/api/task-templates/${template.id}`, { items: [{ title: "x", dueOffsetDays: 9e15 }] })).s === 400);
  check("template kept", (await a("GET", "/api/task-templates")).j.find((x) => x.id === template.id).items.length === 1);
  await a("POST", `/api/task-templates/${template.id}/apply`, { projectId: F });
  check("template applied", (await order()).some((m) => m.taskActivity === "M1"));
  await a("DELETE", `/api/task-templates/${template.id}`);
  await a("DELETE", `/api/projects/${F}`);
});

test("files", async () => {
  const a = await as("a.nguyen");
  const F = (await newProject(a, "E2E files")).id;
  const add = (...args) => upload(a, F, ...args);
  const name = "Naïve — plan (é).pdf";
  const pdf = await add(name, "application/pdf");
  check("keeps the file's name", pdf.j.originalName === name, pdf);
  check("download", (await a("GET", `/api/attachments/${pdf.j.id}/download`)).j === "A".repeat(10));
  const exe = await add("a.exe", "application/x");
  check("wrong type says why", exe.s === 400 && /not allowed/.test(exe.j.error), exe);
  const big = await add("b.pdf", "application/pdf", { size: 21 * 1024 * 1024 });
  check("too big says why", big.s === 413 && /20 MB/.test(big.j.error), big);
  check("another project's RFI", (await add("c.pdf", "application/pdf", { rfiId: "nope" })).s === 400);
  const taskId = (await a("POST", `/api/projects/${F}/tasks`, { title: "photo" })).j.id;
  check("task photo", (await add("p.webp", "image/webp", { taskId })).s === 201);
  check("task photo must be a picture", (await add("p.pdf", "application/pdf", { taskId })).s === 400);
  await a("DELETE", `/api/projects/${F}`);
  check("files go with the project", (await a("GET", `/api/attachments/${pdf.j.id}/download`)).s === 404);
});

test("share links: a contractor answers an RFI", async () => {
  const a = await as("a.nguyen");
  const F = (await newProject(a, "E2E share", { budget: 5 })).id;
  const rfi = (await a("POST", `/api/projects/${F}/rfis`, { rfiNumber: "RFI-1", subject: "q", question: "why", dateRaised: "2026-12-01" })).j;
  const link = (await a("POST", "/api/share-links", { projectId: F, entityType: "rfi", entityId: rfi.id, recipientName: "Con", days: 7 })).j;
  const token = link.url.split("/").pop();
  const anon = client();
  const seen = await anon("GET", `/api/share/${token}`);
  check("opens", seen.s === 200);
  check("shows no money", !/budget|contractValue/i.test(JSON.stringify(seen.j)));
  const answer = new FormData();
  answer.append("message", "Answer");
  answer.append("markDone", "true");
  answer.append("files", new Blob(["x"], { type: "text/plain" }), "n.txt");
  check("answers", (await anon("POST", `/api/share/${token}/respond`, answer)).s === 201);
  check("RFI is answered", (await a("GET", `/api/projects/${F}/rfis`)).j[0].status === "ANSWERED");
  await a("DELETE", `/api/share-links/${link.id ?? link.link?.id}`);
  check("withdrawn", (await anon("GET", `/api/share/${token}`)).s === 410);
  await a("DELETE", `/api/projects/${F}`);
});

test("section locks", async () => {
  const a = await as("a.nguyen");
  const s = await as("s.patel");
  const F = (await newProject(a, "E2E lock")).id;
  await a("POST", `/api/projects/${F}/tender-packages`, { title: "Secret package" });
  check("there before the lock", JSON.stringify((await s("GET", "/api/tender-packages")).j).includes("Secret package"));
  await a("PUT", `/api/projects/${F}/locks/procurement`, { password: "secret1" });
  const visible = async (path) => JSON.stringify((await s("GET", path)).j).includes("Secret package");
  check("hidden on the project", !(await visible(`/api/projects/${F}/tender-packages`)));
  check("hidden in the list of all", !(await visible("/api/tender-packages")));
  check("wrong password", (await s("POST", `/api/projects/${F}/locks/procurement/unlock`, { password: "no" })).s === 403);
  const unlocked = await s("POST", `/api/projects/${F}/locks/procurement/unlock`, { password: "secret1" });
  check("unlocks", unlocked.s === 200, unlocked);
  await a("DELETE", `/api/projects/${F}`);
});

test("approvals and comments", async () => {
  const a = await as("a.nguyen");
  const s = await as("s.patel");
  const F = (await newProject(a, "E2E approvals")).id;
  const approverId = (await whoami(s)).id;
  const v = (await a("POST", `/api/projects/${F}/variations`, { title: "v", dateRaised: "2026-12-01", costImpact: 10 })).j;
  const ask = { entityType: "variation", entityId: v.id, approverId };
  const approval = (await a("POST", "/api/approvals", ask)).j;
  check("asked once", (await a("POST", "/api/approvals", ask)).s === 409);
  check("only the approver decides", (await a("POST", `/api/approvals/${approval.id}/decide`, { decision: "APPROVED" })).s === 403);
  check("a rejection needs a reason", (await s("POST", `/api/approvals/${approval.id}/decide`, { decision: "REJECTED" })).s === 400);
  check("approve", (await s("POST", `/api/approvals/${approval.id}/decide`, { decision: "APPROVED" })).s === 200);
  check("variation approved", (await a("GET", `/api/projects/${F}/variations`)).j[0].status === "APPROVED");

  const comment = (await a("POST", "/api/comments", { projectId: F, entityType: "variation", entityId: v.id, body: "hi", mentionIds: [approverId] })).j;
  check("mention arrives", (await s("GET", "/api/comments/mentions")).j.some((x) => x.id === comment.id));
  check("others can't delete it", (await s("DELETE", `/api/comments/${comment.id}`)).s === 403);
  await a("DELETE", `/api/projects/${F}`);
});

test("gateways, notes, amendments and monthly reports", async () => {
  const a = await as("a.nguyen");
  const s = await as("s.patel");
  const F = (await newProject(a, "E2E governance")).id;
  const gov = `/api/governance/projects/${F}`;
  check("sizing survives junk", (await a("PUT", `${gov}/sizing`, { ratings: [1], comments: "x" })).s < 500);
  check("gateway survives junk", (await a("PUT", `${gov}/gateways/1`, { answers: "zz", assessmentDate: { a: 1 } })).s < 500);
  check("no gateway 99", (await a("PUT", `${gov}/gateways/99`, {})).s === 404);
  for (const [kind, body] of [["benefits", { description: "d" }], ["quality", { deliverable: "d" }], ["land", { landowner: "l", description: "d" }]]) {
    const made = await a("POST", `${gov}/${kind}`, body);
    check(`${kind} add`, made.s === 201, made);
    check(`${kind} change`, (await a("PUT", `/api/governance/${kind}/${made.j.id}`, { comments: "x" })).s === 200);
    check(`${kind} delete`, (await a("DELETE", `/api/governance/${kind}/${made.j.id}`)).s < 300);
  }
  await a("POST", "/api/notes", { projectId: F, title: "E2E note", body: "zebracrossing" });
  check("search finds the note", JSON.stringify((await a("GET", "/api/search?q=zebracrossing")).j).includes("E2E note"));
  for (const q of ["%25", "'", "_", "a%00b", "", "x".repeat(500), "%F0%9F%98%80"]) {
    check(`search ${q.slice(0, 9)}`, (await a("GET", `/api/search?q=${q}`)).s < 500);
  }
  check("amendment", (await a("POST", `/api/projects/${F}/history/amendments`, { title: "t", effectiveDate: "2026-12-01", category: "SCOPE", reason: "r", description: "d" })).s < 300);
  check("timeline", (await a("GET", `/api/projects/${F}/history/timeline`)).s === 200);

  const draft = (await a("GET", `/api/projects/${F}/reports/draft?month=2026-12`)).j;
  const body = { ...draft, month: "2026-12", reportMonth: "2026-12-01T00:00:00.000Z" };
  const report = await a("POST", `/api/projects/${F}/reports`, body);
  check("report", report.s === 201, report);
  check("one report a month", (await a("POST", `/api/projects/${F}/reports`, body)).s === 409);
  check("others can't edit it", (await s("PUT", `/api/reports/${report.j.id}`, {})).s === 403);
  await a("DELETE", `/api/projects/${F}`);
});

test("odd requests and many at once", async () => {
  const cookie = await login("a.nguyen@example.com");
  const a = client(cookie);
  const F = (await newProject(a, "E2E load")).id;
  for (const p of ["http://evil/", "/api/auth/me", "/api/../x"]) {
    check(`batch refuses ${p}`, (await a("GET", `/api/batch?p=${encodeURIComponent(p)}`)).s === 400);
  }
  const broken = await fetch(`${API}/api/projects`, { method: "POST", headers: { cookie, "content-type": "application/json" }, body: "{bad" });
  check("broken JSON", broken.status === 400);
  const made = await Promise.all(Array.from({ length: 40 }, (_, i) => a("POST", `/api/projects/${F}/tasks`, { title: `t${i}` })));
  check("40 at once", made.every((r) => r.s === 201));
  const same = await Promise.all(Array.from({ length: 10 }, (_, i) => a("POST", `/api/projects/${F}/cashflow`, { month: "2030-01-01", type: "FORECAST", amount: i + 1 })));
  check("same month at once", same.every((r) => r.s < 500), same.map((r) => r.s));
  check("one figure for the month", (await a("GET", `/api/projects/${F}/cashflow`)).j.length === 1);
  await a("DELETE", `/api/projects/${F}`);
});

test("the dashboard's lists leave out long text and finished records", async () => {
  const a = await as("a.nguyen");
  const risks = (await a("GET", "/api/risks")).j;
  check("has risks", risks.length > 0);
  check("no long text", !("description" in risks[0]) && !("mitigation" in risks[0]), Object.keys(risks[0]));
  check("only open ones", risks.every((r) => r.status !== "CLOSED"));
  const own = (await a("GET", `/api/projects/${risks[0].projectId}/risks`)).j;
  check("the project's own page has everything", "description" in own[0]);
});
