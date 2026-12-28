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

  await press("Award…");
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
