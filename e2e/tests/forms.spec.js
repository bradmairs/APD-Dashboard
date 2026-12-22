import { test, expect } from "@playwright/test";
import { as, check, open } from "./helpers.js";

// Opens every "+ New…" form on every project tab, fills in whatever it
// asks for, and expects it to save.
async function fillIn(form) {
  // Twice: some fields appear once others are filled in.
  for (const pass of [1, 2]) {
    for (const field of await form.locator("input:visible, textarea:visible, select:visible").all()) {
      if (!(await field.isEditable().catch(() => false))) continue;
      const { tag, type, placeholder, decimal, options, value } = await field.evaluate((e) => ({
        tag: e.tagName, type: e.type, placeholder: e.placeholder ?? "", decimal: e.inputMode === "decimal", value: e.value,
        options: [...(e.options ?? [])].map((o) => o.value).filter(Boolean),
      }));
      if (pass === 2 && value) continue;
      if (tag === "SELECT") {
        if (options.length) await field.selectOption(options.at(-1));
      } else if (!["checkbox", "radio", "file", "color", "range"].includes(type)) {
        const byType = { number: "3", date: "2027-03-04", time: "10:30", month: "2027-03", email: "a@example.com", url: "https://example.com" };
        await field.fill(byType[type] ?? (/dd\/mm/i.test(placeholder) ? "04/03/2027" : decimal ? "3" : "UI test"));
      }
    }
    for (const text of await form.locator("[contenteditable=true]:visible").all()) await text.fill("Details");
  }
}

for (const tab of ["overview", "schedule", "budget", "procurement", "quality", "site"]) {
  test(tab, async ({ browser }) => {
    const call = await as("admin");
    const project = (await call("POST", "/api/projects", { name: `E2E forms ${tab}`, status: "CONSTRUCTION" })).j.id;
    const { context, page, problems } = await open(browser, "admin");
    const go = () => page.goto(`/projects/${project}?tab=${tab}`, { waitUntil: "networkidle" });
    await go();
    const adds = page.locator("main button").filter({ hasText: /^\+ New (?!▾)/, visible: true });
    const names = await adds.allInnerTexts();
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      await page.locator("main button").filter({ hasText: name, visible: true }).first().click();
      const form = page.locator("[role=dialog]").last();
      await fillIn(form);
      await form.locator("button[type=submit]").last().click();
      const saved = await expect(page.locator("[role=dialog]")).toHaveCount(0, { timeout: 5000 }).then(() => true, () => false);
      check(`${name} saves`, saved, saved ? "" : await form.innerText());
      if (!saved) await go();
    }
    expect(problems).toEqual([]);
    await call("DELETE", `/api/projects/${project}`);
    await context.close();
  });
}
