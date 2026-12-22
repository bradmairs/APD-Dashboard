import { test, expect } from "@playwright/test";
import { as, check, open } from "./helpers.js";

test("approval limits send a variation to the right person", async ({ browser }) => {
  const admin = await as("admin");
  const pm = await as("a.nguyen");
  const small = await as("s.patel");
  const users = (await admin("GET", "/api/user-options")).j;
  const id = (name) => users.find((u) => u.name.startsWith(name)).id;
  const limits = (people) => admin("PUT", "/api/admin/settings/approval-limits", { people });
  const F = (await pm("POST", "/api/projects", { name: "E2E limits", status: "CONSTRUCTION" })).j.id;
  const raise = (costImpact, more = {}) => pm("POST", `/api/projects/${F}/variations`, { title: `V${costImpact}`, costImpact, dateRaised: "2026-12-01", ...more });
  const ask = (v, approver) => pm("POST", "/api/approvals", { entityType: "variation", entityId: v.j.id, approverId: id(approver) });
  const status = async (v) => (await pm("GET", `/api/projects/${F}/variations`)).j.find((x) => x.id === v.j.id).status;
  try {
    check("members can't set limits", (await pm("PUT", "/api/admin/settings/approval-limits", { people: [] })).s === 403);
    check("no duplicates", (await limits([{ userId: id("S. Patel"), limit: 1 }, { userId: id("S. Patel"), limit: 2 }])).s === 400);
    check("no zero limit", (await limits([{ userId: id("S. Patel"), limit: 0 }])).s === 400);
    check("saved", (await limits([{ userId: id("Admin"), limit: null }, { userId: id("S. Patel"), limit: 50000 }])).j.people[0].name === "S. Patel");

    const big = await raise(50000.01);
    const refused = await ask(big, "S. Patel");
    check("above their limit", refused.s === 400 && /Admin/.test(refused.j.error), refused);
    check("a saving counts by its size", (await ask(await raise(-60000), "S. Patel")).s === 400);
    check("can't be approved by hand", (await pm("PUT", `/api/variations/${big.j.id}`, { status: "APPROVED" })).s === 403);
    check("or raised as approved", (await raise(10, { status: "APPROVED" })).s === 403);
    check("proposed can be edited", (await pm("PUT", `/api/variations/${big.j.id}`, { costImpact: 70000 })).s === 200);

    const ok = await raise(50000);
    const sent = await ask(ok, "S. Patel");
    check("at their limit", sent.s === 201, sent);
    await pm("PUT", `/api/variations/${ok.j.id}`, { costImpact: 45000 });
    const changed = await small("POST", `/api/approvals/${sent.j.id}/decide`, { decision: "APPROVED" });
    check("a changed value is checked first", changed.s === 409 && /45,000/.test(changed.j.error), changed);
    check("then approved", (await small("POST", `/api/approvals/${sent.j.id}/decide`, { decision: "APPROVED" })).s === 200);
    check("status follows", (await status(ok)) === "APPROVED");
    check("approved value can't be raised above it", (await small("PUT", `/api/variations/${ok.j.id}`, { costImpact: 90000 })).s === 403);
    check("other edits still work", (await pm("PUT", `/api/variations/${ok.j.id}`, { title: "Renamed" })).s === 200);

    const { context, page, problems } = await open(browser, "a.nguyen");
    await page.goto(`/projects/${F}?tab=budget&section=variations`, { waitUntil: "networkidle" });
    await page.locator("li", { hasText: "V50000.01" }).getByText("Request approval").click();
    const form = page.getByRole("dialog", { name: "Request approval" });
    await expect(form.locator("select option:checked")).toHaveText("Admin");
    await expect(form.locator("option", { hasText: "S. Patel" })).toHaveCount(0);
    await form.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Awaiting Admin")).toBeVisible();
    expect(problems).toEqual([]);
    await context.close();

    const settings = await open(browser, "admin");
    await settings.page.goto("/admin/settings");
    const card = settings.page.getByRole("region", { name: "Variation approval limits" });
    for (let n = 2; n > 0; n--) await card.getByText("Remove", { exact: true }).first().click();
    await card.getByText("Save limits").click();
    await expect(card.getByText("Limits are off")).toBeVisible();
    await settings.context.close();
    check("off again", (await pm("PUT", `/api/variations/${big.j.id}`, { status: "APPROVED" })).s === 200);
  } finally {
    await limits([]);
    await pm("DELETE", `/api/projects/${F}`);
  }
});
