import { test, expect } from "@playwright/test";
import { PASSWORD, as, check, dialog, northvale, open, settle } from "./helpers.js";

// How the app behaves in someone's hands.
let P;
test.beforeAll(async () => {
  P = await northvale(await as("admin"));
});

async function signIn(page, password) {
  await page.locator("input[type=email]").fill("admin@example.com");
  await page.locator("input[type=password]").fill(password);
  await page.keyboard.press("Enter");
}

test("a link to a section survives signing in", async ({ browser }) => {
  const { context, page } = await open(browser);
  const link = `/projects/${P}?tab=quality&section=rfis`;
  await page.goto(link);
  await page.waitForURL("**/login");
  await signIn(page, "wrong");
  await expect(page.locator(".text-red-700").first()).toBeVisible();
  await signIn(page, PASSWORD);
  await page.waitForURL(`**${link}`);
  await expect(page.locator("#rfis")).toBeInViewport();
  await context.close();
});

test("being signed out keeps what was typed", async ({ browser }) => {
  const { context, page } = await open(browser, "a.nguyen");
  await page.goto(`/projects/${P}?tab=quality`, { waitUntil: "networkidle" });
  await page.getByText("+ New Risk").click();
  await dialog(page).locator("input").first().fill("Keep me");
  for (const field of await dialog(page).locator("[contenteditable]:visible").all()) await field.fill("x");
  const cookies = await context.cookies();
  await context.clearCookies();
  await dialog(page).locator("button[type=submit]").last().click();
  const bar = page.getByText("You've been signed out");
  await expect(bar).toBeVisible();
  await expect(dialog(page).locator("input").first()).toHaveValue("Keep me");
  await context.addCookies(cookies);
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(bar).toBeHidden();
  await dialog(page).locator("button[type=submit]").last().click();
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  await expect(page.getByText("Keep me").first()).toBeVisible();
  await context.close();
});

test("a page that won't load says so and recovers", async ({ browser }) => {
  const { context, page } = await open(browser, "admin");
  let tries = 0;
  await page.route(/assets\/ReportsPage/, (r) => {
    tries++;
    return r.abort();
  });
  await page.goto("/reports");
  // It reloads itself once first, in case the app was just updated.
  await expect.poll(() => tries).toBe(2);
  await expect(page.getByText("couldn't load this page")).toBeVisible();
  await page.unroute(/assets\/ReportsPage/);
  await page.getByText("Reload", { exact: true }).click();
  await expect(page.getByText("couldn't load this page")).toBeHidden();
  await context.close();
});

test("add, edit, delete and undo a stakeholder", async ({ browser }) => {
  const { context, page, problems } = await open(browser, "admin");
  const call = await as("admin");
  const project = (await call("POST", "/api/projects", { name: "E2E stakeholders", status: "DESIGN" })).j.id;
  const names = async () => (await call("GET", `/api/projects/${project}/stakeholders`)).j.map((s) => s.name).join();
  await page.goto(`/projects/${project}?tab=overview`, { waitUntil: "networkidle" });
  await page.getByText("+ New Stakeholder").click();
  await dialog(page).locator("input").first().fill("Double click");
  await dialog(page).locator("button[type=submit]").last().dblclick();
  await expect(page.locator("[role=dialog]")).toHaveCount(0);
  await settle(page);
  check("a double click saves once", (await names()) === "Double click", await names());

  const row = (name) => page.locator("#stakeholders li", { hasText: name });
  await row("Double click").getByLabel("Edit").click();
  await dialog(page).locator("input").first().fill("Edited");
  await dialog(page).locator("button[type=submit]").last().click();
  await expect(row("Edited")).toBeVisible();
  await row("Edited").getByLabel("Delete").click();
  const confirm = page.locator("[role=alertdialog] button").last();
  await confirm.click({ timeout: 1500 }).catch(() => {});
  await expect(row("Edited")).toHaveCount(0);
  await page.getByText("Undo", { exact: true }).click();
  await expect(row("Edited")).toBeVisible();
  expect(problems).toEqual([]);
  await call("DELETE", `/api/projects/${project}`);
  await context.close();
});

test("search opens the right section", async ({ browser }) => {
  const { context, page } = await open(browser, "admin");
  await (await as("admin"))("POST", "/api/notes", { projectId: P, title: "Giraffe crossing", body: "b" });
  await page.goto("/", { waitUntil: "networkidle" });
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Giraffe");
  await page.getByText("Giraffe crossing").last().click();
  await page.waitForURL(/section=notes/);
  await expect(page.locator("#notes")).toBeInViewport();
  await context.close();
});

test("downloads", async ({ browser }) => {
  const report = (await (await as("admin"))("GET", `/api/projects/${P}/reports`)).j[0].id;
  const { context, page, problems } = await open(browser, "admin");
  for (const [path, button, format] of [
    ["/", /^export/i, "Excel"],
    ["/", /^export/i, "CSV"],
    [`/projects/${P}?tab=quality`, /^export/i, "Excel"],
    ["/reports", /portfolio summary pdf/i],
    ["/reports", /export to excel/i],
    [`/projects/${P}/summary`, /pdf|download/i],
    [`/projects/${P}/closeout-report`, /pdf|download/i],
    [`/projects/${P}/reports/${report}`, /pdf|download/i],
  ]) {
    await page.goto(path, { waitUntil: "networkidle" });
    const waiting = page.waitForEvent("download", { timeout: 20_000 });
    await page.locator("button:enabled", { hasText: button }).filter({ visible: true }).first().click();
    if (format) await page.getByRole("menuitem", { name: format }).click();
    const download = await waiting;
    const file = await download.createReadStream();
    let size = 0;
    for await (const chunk of file) size += chunk.length;
    if (format) check(`${path} ${format}`, download.suggestedFilename().endsWith(format === "Excel" ? ".xlsx" : ".csv"));
    check(`${path} download`, size > 500, String(size));
  }
  expect(problems).toEqual([]);
  await context.close();
});
