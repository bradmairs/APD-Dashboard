import { expect, test } from "@playwright/test";
import { as, check, dialog, open, settle } from "./helpers.js";

const iso = (days) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

test("a tender, from inviting to the contract record", async ({ browser }) => {
  const a = await as("a.nguyen");
  const project = (await a("POST", "/api/projects", { name: "E2E tender run", status: "TENDER" })).j.id;
  const pkg = (await a("POST", `/api/projects/${project}/tender-packages`, {
    title: "Main works", packageNumber: "E-01", method: "SELECTIVE", status: "EVALUATION", estimatedValue: 500000, closingDate: iso(-5), validityDays: 90,
  })).j;
  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto(`/projects/${project}?tab=procurement`);
  const panel = page.locator("#tender-submissions");
  const press = (name) => panel.getByRole("button", { name, exact: true }).click();
  const save = async (name) => {
    await dialog(page).getByRole("button", { name, exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };

  await press("Invite tenderers");
  await page.getByLabel("Companies invited, one per line").fill("Alpha Civil\nBeta Works\n\nalpha civil");
  await save("Add 2 tenderers");
  await expect(panel.getByText("Invited", { exact: true })).toHaveCount(2);

  await press("Set criteria");
  await page.getByRole("button", { name: "Start with a common set" }).click();
  await page.getByLabel("Weighting for Price").fill("30");
  await expect(dialog(page).getByText("it needs to be 100%")).toBeVisible();
  await expect(dialog(page).getByRole("button", { name: "Save", exact: true })).toBeDisabled();
  await page.getByLabel("Weighting for Price").fill("40");
  await save("Save");

  for (const [name, price] of [["Alpha Civil", "400000"], ["Beta Works", "500000"]]) {
    await panel.locator("tr", { hasText: name }).getByRole("button", { name: "Edit" }).click();
    await page.getByLabel("Tender received").check();
    await dialog(page).locator("input[type=number]").first().fill(price);
    await dialog(page).locator("select").first().selectOption("yes");
    await save("Save Submission");
  }
  await expect(page.locator("#tender-packages").getByText("2 responses: at least 3 are needed at this value")).toBeVisible();

  await press("Score");
  for (const row of await dialog(page).locator("tbody tr").all()) {
    const boxes = await row.locator("input").all();
    if (boxes.length === 2) {
      await boxes[0].fill("5");
      await boxes[1].fill("9");
    }
  }
  await save("Save scores");
  // 40% of 10 + 60% of 5; and 40% of 8 + 60% of 9.
  await expect(panel.locator("tbody tr").first()).toContainText("Beta Works");
  await expect(panel.locator("tbody tr").first()).toContainText("86");
  await expect(panel.locator("tbody tr").nth(1)).toContainText("70");

  await press("Recommend");
  await expect(page.getByLabel("Recommended tenderer").locator("option:checked")).toContainText("Beta Works");
  await dialog(page).locator("[contenteditable], textarea").first().fill("Best program.");
  await save("Save");

  // Not until it's approved.
  await press("Award…");
  await expect(dialog(page).getByText("hasn't been approved yet")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await press("Request approval");
  await page.getByLabel("Who approves it?").selectOption({ label: "S. Patel" });
  await save("Send");
  await expect(panel.getByText("Awaiting S. Patel")).toBeVisible();
  const boss = await open(browser, "s.patel");
  await boss.page.goto("/approvals");
  const ask = boss.page.locator("li", { hasText: "E-01 Main works to Beta Works" });
  await expect(ask.getByText("$500,000")).toBeVisible();
  await expect(ask.getByRole("link", { name: "Read the evaluation report" })).toBeVisible();
  await ask.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(ask).toHaveCount(0);
  expect(boss.problems).toEqual([]);
  await boss.context.close();
  await page.reload();
  await expect(page.locator("#tender-packages").getByText("Approved by S. Patel: ready to award")).toBeVisible();

  await press("Award…");
  await expect(dialog(page).getByText(/Approved by S. Patel/)).toBeVisible();
  await expect(page.getByLabel("Award to").locator("option:checked")).toContainText("recommended");
  await page.getByLabel("Contract number").fill("C-900");
  await page.getByLabel("Contingency ($, excl. GST)").fill("25000");
  await save("Award");
  const contracts = (await a("GET", `/api/projects/${project}/contracts`)).j;
  check("one contract, filled in", contracts.length === 1 && contracts[0].partyName === "Beta Works" && Number(contracts[0].contractValue) === 500000 && contracts[0].contractNumber === "C-900", contracts);

  await press("Mark 1 unsuccessful as told today");
  await expect(panel.getByText(/Told the outcome/)).toBeVisible();
  await panel.getByRole("link", { name: "Evaluation report" }).click();
  await expect(page.getByText(/Awarded to Beta Works for \$500,000/)).toBeVisible();
  await expect(page.getByText("Best program.")).toBeVisible();
  await expect(page.getByText(/Approved by S. Patel on .*, up to \$500,000/)).toBeVisible();
  expect(problems).toEqual([]);
  await context.close();

  const again = await a("POST", `/api/tender-packages/${pkg.id}/award`, { tendererName: "X", contract: { partyType: "CONTRACTOR" } });
  check("can't be awarded twice", again.s === 409, again);
  check("no second contract", (await a("POST", `/api/tender-packages/${pkg.id}/contract`, { partyType: "CONTRACTOR" })).s === 409);
});

test("queries are logged and answered, and come back from the bin", async ({ browser }) => {
  const a = await as("a.nguyen");
  const project = (await a("POST", "/api/projects", { name: "E2E tender log", status: "TENDER" })).j.id;
  const pkg = (await a("POST", `/api/projects/${project}/tender-packages`, { title: "Fencing", status: "ISSUED", closingDate: iso(20) })).j;
  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto(`/projects/${project}?tab=procurement`);
  const panel = page.locator("#tender-packages");
  await panel.getByRole("button", { name: /Fencing/ }).click();
  await panel.getByRole("button", { name: "+ Query" }).click();
  await page.getByLabel("Question").fill("Gate width?");
  await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(panel.getByText("Answer 1 tenderer query")).toBeVisible();
  await panel.locator("li li", { hasText: "Gate width?" }).getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Answer", { exact: true }).fill("4 m");
  await dialog(page).getByRole("button", { name: "Save", exact: true }).click();
  await expect(panel.getByText("Answer 1 tenderer query")).toHaveCount(0);
  await settle(page);
  expect(problems).toEqual([]);
  await context.close();
  const [entry] = (await a("GET", `/api/projects/${project}/tender-log`)).j;
  check("answered today", entry.response === "4 m" && !!entry.responseDate, entry);
  await a("DELETE", `/api/tender-log/${entry.id}`);
  check("restored", (await a("POST", `/api/recycle-bin/${entry.id}/restore`)).s === 200);
  // The package takes its log and tenderers to the bin and back.
  await a("POST", `/api/tender-packages/${pkg.id}/submissions`, { tendererName: "Gamma", stage: "INVITED" });
  await a("DELETE", `/api/tender-packages/${pkg.id}`);
  await a("POST", `/api/recycle-bin/${pkg.id}/restore`);
  check("log back", (await a("GET", `/api/projects/${project}/tender-log`)).j.length === 1);
  check("tenderer back, still invited", (await a("GET", `/api/projects/${project}/tender-submissions`)).j[0]?.stage === "INVITED");
});

test("tender rules: bad values, viewers and the section lock", async () => {
  const a = await as("a.nguyen");
  const b = await as("s.patel");
  const viewer = await as("k.fraser");
  const project = (await a("POST", "/api/projects", { name: "E2E tender rules", status: "TENDER" })).j.id;
  const pkg = (await a("POST", `/api/projects/${project}/tender-packages`, { title: "Locked works" })).j;
  const put = (d) => a("PUT", `/api/tender-packages/${pkg.id}`, d);
  for (const bad of [{ criteria: [{ id: "a", name: "", weight: 1 }] }, { panel: [{ name: "A", conflict: "?" }] }, { validityDays: 0 }, { targetAwardDate: "soon" }]) {
    check("refused", (await put(bad)).s === 400, bad);
  }
  const s = (await a("POST", `/api/tender-packages/${pkg.id}/submissions`, { tendererName: "Delta" })).j;
  check("score over 10 refused", (await a("PUT", `/api/tender-submissions/${s.id}`, { scores: { x: 11 } })).s === 400);
  await a("PUT", `/api/tender-submissions/${s.id}`, { scores: { x: 5 } });
  check("scores add to those there", JSON.stringify((await b("PUT", `/api/tender-submissions/${s.id}`, { scores: { y: 6 } })).j.scores) === '{"x":5,"y":6}');
  check("viewer can't award", (await viewer("POST", `/api/tender-packages/${pkg.id}/award`, { tendererName: "Delta" })).s === 403);
  check("award needs a tenderer", (await a("POST", `/api/tender-packages/${pkg.id}/award`, {})).s === 400);
  check("bad contract stops the award", (await a("POST", `/api/tender-packages/${pkg.id}/award`, { submissionId: s.id, contract: { partyType: "?" } })).s === 400);
  const entry = (await a("POST", `/api/tender-packages/${pkg.id}/log`, { kind: "QUERY", subject: "Secret question", date: iso(0) })).j;

  await a("PUT", `/api/projects/${project}/locks/procurement`, { password: "letmein99" });
  const locked = [
    ["award", await b("POST", `/api/tender-packages/${pkg.id}/award`, { tendererName: "Delta" })],
    ["ask for approval", await b("POST", "/api/approvals", { entityType: "tenderAward", entityId: pkg.id, approverId: "x" })],
    ["panel scores", await b("PUT", `/api/tender-packages/${pkg.id}/panel-scores`, { memberId: "x", scores: {} })],
    ["contract", await b("POST", `/api/tender-packages/${pkg.id}/contract`, { partyType: "CONTRACTOR" })],
    ["add to log", await b("POST", `/api/tender-packages/${pkg.id}/log`, { kind: "QUERY", subject: "x", date: iso(0) })],
    ["edit log", await b("PUT", `/api/tender-log/${entry.id}`, { subject: "Mine", _was: { subject: "Other" } })],
    ["delete log", await b("DELETE", `/api/tender-log/${entry.id}`)],
  ];
  for (const [what, r] of locked) check(`${what} is locked`, r.s === 423 && !JSON.stringify(r.j).includes("Secret"), r);
  check("log hidden", (await b("GET", `/api/projects/${project}/tender-log`)).j.length === 0);
  const pipeline = (await b("GET", "/api/tender-packages/pipeline")).j;
  check("left off the Tenders page", !JSON.stringify(pipeline).includes("Locked works") && pipeline.lockedProjects >= 1);
});

const me = async (call) => (await call("GET", "/api/auth/me")).j;

async function recommended(a, name) {
  const project = (await a("POST", "/api/projects", { name, status: "TENDER" })).j.id;
  const pkg = (await a("POST", `/api/projects/${project}/tender-packages`, { title: "Hush works", status: "EVALUATION", closingDate: iso(-5) })).j;
  const add = async (tendererName, tenderPrice, more = {}) =>
    (await a("POST", `/api/tender-packages/${pkg.id}/submissions`, { tendererName, tenderPrice, conforming: true, ...more })).j;
  return { project, pkg, one: await add("Quiet Civil", "1000", { recommended: true }), two: await add("Loud Civil", "900") };
}

test("approval to award: who, what and when", async () => {
  const a = await as("a.nguyen");
  const b = await as("s.patel");
  const admin = await as("admin");
  const [aId, bId] = [(await me(a)).id, (await me(b)).id];
  const { project, pkg, one, two } = await recommended(a, "E2E award approval");
  const ask = (approverId) => a("POST", "/api/approvals", { entityType: "tenderAward", entityId: pkg.id, approverId });
  const award = (d) => a("POST", `/api/tender-packages/${pkg.id}/award`, d);
  const decide = (who, id, decision, comment) => who("POST", `/api/approvals/${id}/decide`, { decision, comment });

  check("status can't skip the award step", (await a("PUT", `/api/tender-packages/${pkg.id}`, { status: "AWARDED" })).s === 400);
  check("needs approval", (await award({ submissionId: one.id, awardedValue: 1000 })).s === 400);
  check("not your own", (await ask(aId)).s === 400);
  // The variation limits don't apply to awards.
  await admin("PUT", "/api/admin/settings/approval-limits", { people: [{ userId: bId, limit: 1 }] });
  const first = await ask(bId);
  check("asked, whatever the variation limit", first.s === 201, first);
  check("still waiting", (await award({ submissionId: one.id, awardedValue: 1000 })).s === 400);
  check("the asker can't decide", (await decide(a, first.j.id, "APPROVED")).s === 403);

  // The recommendation changes while it's waiting.
  await a("PUT", `/api/tender-submissions/${one.id}`, { recommended: false });
  check("nothing to approve", (await decide(b, first.j.id, "APPROVED")).s === 409);
  await a("PUT", `/api/tender-submissions/${two.id}`, { recommended: true });
  const changed = await decide(b, first.j.id, "APPROVED");
  check("told of the change", changed.s === 409 && /different tenderer/.test(changed.j.error), changed);
  const approved = await decide(b, first.j.id, "APPROVED");
  check("then approves the new one", approved.s === 200 && approved.j.entityLabel.endsWith("Loud Civil") && Number(approved.j.amount) === 900, approved);
  await admin("PUT", "/api/admin/settings/approval-limits", { people: [] });

  check("not another tenderer", (await award({ submissionId: one.id, awardedValue: 900 })).s === 400);
  check("not a higher value", (await award({ submissionId: two.id, awardedValue: 901 })).s === 400);
  check("a lower value is fine", (await award({ submissionId: two.id, awardedValue: 890 })).s === 200);

  // Locked: only those it's between know it's there, and not what it says.
  const c = await recommended(a, "E2E locked approval");
  const second = (await a("POST", "/api/approvals", { entityType: "tenderAward", entityId: c.pkg.id, approverId: bId })).j;
  await a("PUT", `/api/projects/${c.project}/locks/procurement`, { password: "letmein99" });
  const seen = (await b("GET", "/api/approvals?mine=pending")).j;
  check("approver sees it's locked", seen.some((x) => x.id === second.id && /unlock/.test(x.entityLabel) && x.amount === null));
  check("others don't", (await admin("GET", `/api/approvals?projectId=${c.project}`)).j.length === 0);
  check("no names", !JSON.stringify(seen).includes("Quiet Civil"));
  check("can't decide it locked", (await decide(b, second.id, "REJECTED", "no")).s === 423);
  check("the project's activity keeps quiet", !JSON.stringify((await b("GET", `/api/projects/${c.project}/activity`)).j).includes("Hush works"));
  check("so does everyone's", !(await b("GET", "/api/activity/recent")).j.some((x) => x.projectId === c.project && x.action.includes("Hush works")));
  check("unlocked again", (await admin("DELETE", `/api/projects/${c.project}/locks/procurement`)).s < 300);
  await a("DELETE", `/api/tender-packages/${c.pkg.id}`);
  check("deleting it takes the request away", !(await b("GET", "/api/approvals?mine=pending")).j.some((x) => x.id === second.id));

  // Approved outside the dashboard.
  const d = await recommended(a, "E2E outside approval");
  const outside = await a("POST", `/api/tender-packages/${d.pkg.id}/award`, { submissionId: d.one.id, awardedValue: 1000, approvalRef: "DOC-1", contract: { partyType: "CONTRACTOR" } });
  check("a reference will do", outside.s === 200 && outside.j.awardApprovalRef === "DOC-1", outside);
  check("and goes on the contract", (await a("GET", `/api/projects/${d.project}/contracts`)).j[0].approvalDocRef === "DOC-1");
});

test("panel members score separately, then agree", async ({ browser }) => {
  const a = await as("a.nguyen");
  const b = await as("s.patel");
  const [aMe, bMe] = [await me(a), await me(b)];
  const { project, pkg, one, two } = await recommended(a, "E2E panel");
  await a("PUT", `/api/tender-packages/${pkg.id}`, {
    criteria: [{ id: "p", name: "Price", weight: 50, fromPrice: true }, { id: "m", name: "Method", weight: 50, fromPrice: false }],
    panel: [
      { id: "a", name: aMe.name, userId: aMe.id, conflict: "NONE" },
      { id: "b", name: bMe.name, userId: bMe.id, conflict: "NONE" },
      { id: "x", name: "Outside Expert", conflict: "NONE" },
      { id: "o", name: "Observer", conflict: "NONE", scoring: false },
    ],
  });
  const put = (who, memberId, scores) => who("PUT", `/api/tender-packages/${pkg.id}/panel-scores`, { memberId, scores });
  const get = async (who) => (await who("GET", `/api/projects/${project}/panel-scores`)).j[0];
  check("B scores", (await put(b, "b", { [one.id]: { m: 8 }, [two.id]: { m: 6 } })).s === 204);
  check("not for someone else", (await put(b, "a", { [one.id]: { m: 1 } })).s === 403);
  check("not an observer", (await put(a, "o", { [one.id]: { m: 1 } })).s === 400);
  check("not over 10", (await put(a, "a", { [one.id]: { m: 11 } })).s === 400);
  check("not the price", (await put(a, "a", { [one.id]: { p: 5 } })).s === 400);
  const before = await get(a);
  check("held back until A has finished", before.hidden && before.scores.length === 0 && before.toScore.join() === "a,x", before);
  check("B sees their own", (await get(b)).scores.length === 2);

  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto(`/projects/${project}?tab=procurement`);
  const panel = page.locator("#tender-submissions");
  const save = async () => {
    await dialog(page).getByRole("button", { name: "Save scores" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  };
  await expect(page.locator("#tender-packages").getByText("2 panel members still to score")).toBeVisible();
  await panel.getByRole("button", { name: "Agree scores" }).click();
  await expect(dialog(page).getByText(/once you've finished your own/)).toBeVisible();
  await dialog(page).getByRole("button", { name: "Cancel" }).click();
  await panel.getByRole("button", { name: "My scores" }).click();
  await page.getByLabel("Method: Quiet Civil").fill("9");
  await page.getByLabel("Method: Loud Civil").fill("5");
  // And for the expert, who has no account.
  await page.getByLabel("Scores from").selectOption({ label: "Outside Expert" });
  await expect(page.getByLabel("Method: Quiet Civil")).toHaveValue("");
  await page.getByLabel("Method: Quiet Civil").fill("7");
  await page.getByLabel("Method: Loud Civil").fill("7");
  await save();
  await expect(page.locator("#tender-packages").getByText("Agree the final scores for 2 tenders")).toBeVisible();
  await panel.getByRole("button", { name: "Agree scores" }).click();
  await expect(dialog(page).getByText("Average 8")).toBeVisible();
  await dialog(page).getByRole("button", { name: "Fill the blanks with the panel's average" }).click();
  await expect(page.getByLabel("Method: Loud Civil")).toHaveValue("6");
  await save();
  // 50% of 9 + 50% of 8; and 50% of 10 + 50% of 6.
  await expect(panel.locator("tbody tr", { hasText: "Quiet Civil" })).toContainText("85");
  await expect(panel.locator("tbody tr", { hasText: "Loud Civil" })).toContainText("80");
  await settle(page);
  expect(problems).toEqual([]);
  await context.close();

  // Both of B's saves at once are kept, and the bin keeps panel scores.
  await Promise.all([put(b, "b", { [one.id]: { m: 3 } }), put(b, "b", { [two.id]: { m: 4 } })]);
  await a("DELETE", `/api/tender-packages/${pkg.id}`);
  const back = await a("POST", `/api/recycle-bin/${pkg.id}/restore`);
  check("restored", back.s === 200, back);
  const after = (await get(a)).scores.filter((s) => s.memberId === "b").map((s) => s.scores.m).sort();
  check("kept", after.join() === "3,4", after);
});

test("tender defaults and dates in the bell", async ({ browser }) => {
  const a = await as("a.nguyen");
  const admin = await as("admin");
  const was = (await a("GET", "/api/tender-packages/defaults")).j;
  check("only an admin changes them", (await a("PUT", "/api/admin/settings/tender-defaults", was)).s === 403);
  check("must add up", (await admin("PUT", "/api/admin/settings/tender-defaults", { ...was, criteria: was.criteria.slice(1) })).s === 400);
  const boss = await open(browser, "admin");
  await boss.page.goto("/admin/settings");
  await boss.page.getByLabel("Months from going to market to award").fill("6");
  await boss.page.getByRole("button", { name: "Save tender defaults" }).click();
  await expect(boss.page.getByText("Saved.", { exact: true })).toBeVisible();
  check("saved", (await a("GET", "/api/tender-packages/defaults")).j.marketToAwardMonths === 6);
  await admin("PUT", "/api/admin/settings/tender-defaults", was);
  expect(boss.problems).toEqual([]);
  await boss.context.close();

  const project = (await a("POST", "/api/projects", { name: "E2E tender bell", status: "TENDER", projectManagerId: (await me(a)).id })).j.id;
  const add = (d) => a("POST", `/api/projects/${project}/tender-packages`, d);
  await add({ title: "Bell closing", status: "ISSUED", closingDate: iso(3) });
  await add({ title: "Bell expiring", status: "EVALUATION", closingDate: iso(-20), validityDays: 30 });
  await add({ title: "Bell later", status: "ISSUED", closingDate: iso(30) });
  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto("/");
  await page.getByRole("button", { name: "Notifications" }).click();
  await expect(page.getByRole("link", { name: "Closing: Bell closing" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Prices expiring: Bell expiring" })).toBeVisible();
  await expect(page.getByText("Bell later")).toHaveCount(0);
  await page.getByRole("link", { name: "Closing: Bell closing" }).click();
  await expect(page).toHaveURL(/tab=procurement/);
  await settle(page);
  expect(problems).toEqual([]);
  await context.close();
});
