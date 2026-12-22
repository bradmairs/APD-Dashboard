import { test, expect } from "@playwright/test";
import { as, check, login, open, API } from "./helpers.js";

const PASSWORD = "river stones 42";

// A contractor's own requests, with their own cookie.
async function contractor(token) {
  let cookie = "";
  const call = async (method, path, body) => {
    const form = body instanceof FormData;
    const r = await fetch(`${API}/api/contractor${path}`, { method, headers: { cookie, ...(body && !form ? { "Content-Type": "application/json" } : {}) }, body: form ? body : body && JSON.stringify(body) });
    const set = r.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const text = await r.text();
    return { s: r.status, set, text, j: text.startsWith("{") ? JSON.parse(text) : null };
  };
  if (token) await call("POST", `/setup/${token}`, { password: PASSWORD });
  return Object.assign(call, { cookie: () => cookie });
}

test("contractors see their own items and nothing else", async ({ browser }) => {
  const admin = await as("admin");
  const pm = await as("a.nguyen");
  const run = Date.now();
  const made = { accounts: [], projects: [] };
  const project = async (name) => {
    const id = (await pm("POST", "/api/projects", { name: `${name} ${run}`, status: "CONSTRUCTION", budget: 987654 })).j.id;
    made.projects.push(id);
    return id;
  };
  const contract = async (projectId, partyName) =>
    (await pm("POST", `/api/projects/${projectId}/contracts`, { partyType: "CONTRACTOR", partyName, contractNumber: `C-${partyName}`, contractValue: 100000, notes: "PRIVATE contract note" })).j.id;
  const account = async (company) => {
    const r = await admin("POST", "/api/contractors", { company: `${company} ${run}`, contactName: `${company} Person`, email: `${company}.${run}@example.com`.toLowerCase() });
    check("account made", r.s === 201, r);
    made.accounts.push(r.j.id);
    return { id: r.j.id, token: r.j.setup.path.split("/").pop() };
  };
  try {
    const P1 = await project("Portal one");
    const P2 = await project("Portal two");
    const acme = await contract(P1, `Acme ${run}`);
    const bolt = await contract(P1, `Bolt ${run}`);
    const bolt2 = await contract(P2, `Bolt ${run}`);
    const claim = (contractId, claimNumber, more = {}) => pm("POST", `/api/projects/${P1}/payment-claims`, { contractId, claimNumber, claimedAmount: 1000, dateSubmitted: "2026-12-01", notes: "PRIVATE claim note", ...more });
    check("claim", (await claim(acme, "A-1", { certifiedAmount: 777 })).s === 201);
    check("claim", (await claim(acme, "A-2", { certifiedAmount: 888, status: "CERTIFIED" })).s === 201);
    check("claim", (await claim(bolt, "B-1")).s === 201);

    // Only admins manage accounts.
    check("members can't list", (await pm("GET", "/api/contractors")).s === 403);
    check("or add", (await pm("POST", "/api/contractors", {})).s === 403);
    const a = await account("Acme");
    const b = await account("Bolt");
    check("one per company", (await admin("POST", "/api/contractors", { company: `ACME ${run}`, contactName: "X", email: `x${run}@example.com` })).s === 400);

    // Can't be shared with before they have a contract there.
    const rfi = (n, more = {}) => pm("POST", `/api/projects/${P1}/rfis`, { rfiNumber: n, subject: `Subject ${n}`, question: `Question ${n}`, notes: "PRIVATE rfi note", dateRaised: "2026-12-01", ...more });
    check("no contract yet", (await rfi("R-0", { contractorId: a.id })).s === 400);
    const open1 = (await rfi("R-1", { raisedTo: `acme ${run}` })).j;
    const closed = (await rfi("R-2", { raisedTo: `Acme ${run}`, status: "CLOSED" })).j;
    const shared = await admin("PUT", `/api/contractors/${a.id}/contracts`, { contractIds: [acme], shareOpen: true });
    check("open ones raised to them are shared", shared.j.shared === 1, shared);
    await admin("PUT", `/api/contractors/${b.id}/contracts`, { contractIds: [bolt, bolt2], shareOpen: false });
    const theirs = (await rfi("R-3", { contractorId: b.id })).j;
    const unshared = (await rfi("R-4")).j;
    const defect = (await pm("POST", `/api/projects/${P1}/defects`, { title: "Cracked slab", description: "Near **gate**", notes: "PRIVATE defect note", dateRaised: "2026-12-01", contractorId: a.id })).j;
    check("shared", defect.contractorId === a.id, defect);
    check("other project's contractor refused", (await pm("POST", `/api/projects/${P2}/defects`, { title: "x", dateRaised: "2026-12-01", contractorId: a.id })).s === 400);
    const attach = async (more) => {
      const f = new FormData();
      Object.entries(more).forEach(([k, v]) => f.append(k, v));
      f.append("file", new Blob(["hello"]), "slab.txt");
      return (await pm("POST", `/api/projects/${P1}/attachments`, f)).j.id;
    };
    const file = await attach({ defectId: defect.id });
    const otherFile = await attach({ rfiId: theirs.id });
    await pm("POST", "/api/comments", { projectId: P1, entityType: "defect", entityId: defect.id, entityLabel: "x", body: "PRIVATE staff comment" });

    // The setup link: long enough password, once only.
    const nobody = await contractor();
    check("short password", (await nobody("POST", `/setup/${a.token}`, { password: "short" })).s === 400);
    check("shows who it's for", (await nobody("GET", `/setup/${a.token}`)).j.company === `Acme ${run}`);
    check("signed out", (await nobody("GET", "/records")).s === 401);
    const A = await contractor(a.token);
    const B = await contractor(b.token);
    check("link used up", (await nobody("POST", `/setup/${a.token}`, { password: PASSWORD })).s === 410);

    // What each sees.
    const mine = await A("GET", "/records");
    check("signed in", mine.s === 200, mine);
    const [only, ...rest] = mine.j.projects;
    check("one project", only.id === P1 && !rest.length);
    check("own RFIs", only.rfis.map((r) => r.rfiNumber).join() === "R-1", only.rfis);
    check("own defects", only.defects.map((d) => d.id).join() === defect.id);
    check("own claims", only.claims.map((c) => c.claimNumber).sort().join() === "A-1,A-2", only.claims);
    check("uncertified amounts hidden", only.claims.find((c) => c.claimNumber === "A-1").certifiedAmount === null && Number(only.claims.find((c) => c.claimNumber === "A-2").certifiedAmount) === 888);
    check("no notes, budgets or others", !/PRIVATE|987654|100000|Bolt|B-1|R-3/.test(mine.text), mine.text);
    check("Bolt sees both projects", (await B("GET", "/records")).j.projects.length === 2);

    const record = await A("GET", `/records/defect/${defect.id}`);
    check("opens theirs", record.s === 200 && record.j.files.length === 1, record);
    check("nothing private", !/PRIVATE/.test(record.text));
    check("their file", (await A("GET", `/records/defect/${defect.id}/files/${file}`)).text === "hello");
    for (const [what, path] of [
      ["another contractor's RFI", `/records/rfi/${theirs.id}`],
      ["an unshared RFI", `/records/rfi/${unshared.id}`],
      ["a closed one that wasn't shared", `/records/rfi/${closed.id}`],
      ["a defect as an RFI", `/records/rfi/${defect.id}`],
      ["another kind", `/records/variation/${defect.id}`],
      ["another record's file", `/records/defect/${defect.id}/files/${otherFile}`],
    ]) check(what, (await A("GET", path)).s === 404);
    check("can't answer another's", (await A("POST", `/records/rfi/${theirs.id}/respond`, new FormData())).s === 404);

    // Neither sign-in works in the other's place.
    for (const path of ["/api/auth/me", "/api/projects", `/api/projects/${P1}`, `/api/attachments/${file}/download`, "/api/contractors", "/api/batch"]) {
      const value = A.cookie().split("=").slice(1).join("=");
      for (const cookie of [A.cookie(), `apd_token=${value}`]) {
        check(`${path} refuses a contractor`, (await fetch(API + path, { headers: { cookie } })).status !== 200);
      }
    }
    const staffToken = (await login("admin@example.com")).split("=").slice(1).join("=");
    check("really signed in", staffToken.length > 50);
    check("staff can't open the portal", (await fetch(`${API}/api/contractor/records`, { headers: { cookie: `apd_token=${staffToken}; ${A.cookie().split("=")[0]}=${staffToken}` } })).status === 401);

    // Responding.
    const form = new FormData();
    form.append("message", "Fixed today");
    form.append("markDone", "true");
    form.append("files", new Blob(["after"]), "after.txt");
    check("responds", (await A("POST", `/records/defect/${defect.id}/respond`, form)).s === 201);
    const after = await A("GET", `/records/defect/${defect.id}`);
    check("reads it back", after.j.responses.length === 1 && after.j.responses[0].authorName === "Acme Person" && after.j.files.length === 2, after);
    check("rectified, file on the defect", (await pm("GET", `/api/projects/${P1}/defects`)).j[0].status === "RECTIFIED" && (await pm("GET", `/api/projects/${P1}/attachments`)).j.filter((x) => x.defectId === defect.id).length === 2);
    // Moved to Bolt: Acme's replies stay between Acme and GVW.
    await pm("PUT", `/api/defects/${defect.id}`, { contractorId: b.id });
    check("gone from Acme", (await A("GET", `/records/defect/${defect.id}`)).s === 404);
    check("no earlier replies for Bolt", (await B("GET", `/records/defect/${defect.id}`)).j.responses.length === 0);
    await pm("PUT", `/api/defects/${defect.id}`, { contractorId: a.id });

    // Reset, contract removed, turned off.
    const again = await admin("POST", `/api/contractors/${a.id}/setup-link`);
    check("still signed in until it's used", (await A("GET", "/records")).s === 200);
    const A2 = await contractor(again.j.setup.path.split("/").pop());
    check("the old sign-in ends", (await A("GET", "/records")).s === 401);
    check("wrong password", (await nobody("POST", "/sign-in", { email: `acme.${run}@example.com`, password: "nope" })).s === 401);
    await admin("PUT", `/api/contractors/${a.id}/contracts`, { contractIds: [] });
    check("no contract, nothing to see", (await A2("GET", "/records")).j.projects.length === 0 && (await A2("GET", `/records/rfi/${open1.id}`)).s === 404);
    await admin("PUT", `/api/contractors/${a.id}/contracts`, { contractIds: [acme] });

    // In the browser, on a phone.
    const context = await browser.newContext({ viewport: { width: 390, height: 800 } });
    const page = await context.newPage();
    await page.goto("/contractor");
    await page.getByLabel("Email").fill(`acme.${run}@example.com`);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { name: "1 item needs your attention" })).toBeVisible();
    await page.getByRole("link", { name: /R-1/ }).click();
    await page.getByLabel(/response/i).first().fill("Use the 20 t crane");
    await page.getByText("This answers the RFI").click();
    await page.getByRole("button", { name: /send/i }).click();
    await expect(page.getByText(/has been sent to GVW/)).toBeVisible();
    await page.getByRole("link", { name: /All your items/ }).click();
    await expect(page.getByRole("heading", { name: "Nothing is waiting on you" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await admin("PUT", `/api/contractors/${a.id}/active`, { active: false });
    await page.reload();
    await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
    await context.close();
    check("can't sign in when off", (await nobody("POST", "/sign-in", { email: `acme.${run}@example.com`, password: PASSWORD })).s === 401);

    // GVW's side in the browser: the form offers contractors on the project.
    const { page: staff, context: staffContext } = await open(browser, "admin");
    await staff.goto("/admin/contractors");
    await expect(staff.getByRole("region", { name: `Bolt ${run}` })).toContainText("Portal two");
    await staffContext.close();
  } finally {
    for (const id of made.projects) await admin("DELETE", `/api/projects/${id}`);
    for (const id of made.accounts) await admin("PUT", `/api/contractors/${id}/active`, { active: false });
  }
});
