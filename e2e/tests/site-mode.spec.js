import { test, expect } from "@playwright/test";
import { as, check, open } from "./helpers.js";

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const photo = (name) => ({ name, mimeType: "image/png", buffer: PNG });

test("site mode records without signal and sends once", async ({ browser }) => {
  const pm = await as("a.nguyen");
  const name = `Site mode ${Date.now()}`;
  const P = (await pm("POST", "/api/projects", { name, status: "CONSTRUCTION" })).j.id;
  const visits = async () => (await pm("GET", `/api/projects/${P}/site-visits`)).j;
  const defects = async () => (await pm("GET", `/api/projects/${P}/defects`)).j;
  const files = async () => (await pm("GET", `/api/projects/${P}/attachments`)).j;
  const { page, context } = await open(browser, "a.nguyen", { viewport: { width: 390, height: 800 } });
  try {
    await page.goto("/site");
    await expect(page.getByText(/Ready to open without signal/)).toBeVisible();

    // No signal, page closed and opened again.
    await context.setOffline(true);
    await page.goto("/site");
    await expect(page.getByText(/No signal/)).toBeVisible();
    await page.getByRole("button", { name: "Site visit" }).click();
    await page.getByLabel("Project").selectOption({ label: name });
    await page.getByLabel("Location").fill("Tank 2");
    await page.getByLabel("Notes").fill("Half typed");
    await page.getByLabel("Choose photos").setInputFiles([photo("one.png"), photo("two.png"), { name: "plan.pdf", mimeType: "application/pdf", buffer: PNG }]);
    await expect(page.getByRole("alert")).toContainText("plan.pdf");
    await expect(page.getByRole("img", { name: "two.png" })).toBeVisible();
    // A dead battery halfway through loses nothing.
    await page.goto("/site");
    await page.getByRole("button", { name: /Visit: Tank 2/ }).click();
    await expect(page.getByLabel("Notes")).toHaveValue("Half typed");
    await page.getByLabel("Notes").fill("All typed");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved on this phone")).toBeVisible();

    await page.getByRole("button", { name: "Defect", exact: true }).click();
    await expect(page.getByLabel("Project")).toHaveValue(P);
    await page.getByLabel("What's wrong").fill("Loose handrail");
    await page.getByLabel("Choose photos").setInputFiles(photo("rail.png"));
    await expect(page.getByRole("img", { name: "rail.png" })).toBeVisible();
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("button", { name: /Defect: Loose handrail/ })).toBeVisible();
    check("nothing sent yet", (await visits()).length === 0 && (await defects()).length === 0);

    // Signal returns, but the first answers get lost on the way back.
    let lost = 0;
    await context.route(/\/api\/.*(site-visits|photos|attachments|defects)$/, async (route) => {
      if (route.request().method() !== "POST" || lost >= 2) return route.continue();
      lost++;
      await route.fetch();
      await route.abort();
    });
    await context.setOffline(false);
    await expect(async () => {
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect(page.getByText("Nothing waiting.")).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 30_000 });
    check("answers were lost", lost === 2, lost);
    const [visit, ...more] = await visits();
    check("one visit", visit.location === "Tank 2" && visit.discussionNotes === "All typed" && !more.length, more);
    check("two photos", (await pm("GET", `/api/site-visits/${visit.id}/photos`)).j.length === 2);
    const found = await defects();
    check("one defect", found.length === 1 && found[0].title === "Loose handrail" && found[0].raisedByName.startsWith("A. Nguyen"), found);
    check("its photo", (await files()).filter((f) => f.defectId === found[0].id).length === 1);

    // Deleted since: sending again doesn't bring it back.
    await pm("DELETE", `/api/defects/${found[0].id}`);
    check("stays deleted", (await pm("POST", `/api/projects/${P}/defects`, { id: found[0].id, title: "Loose handrail", dateRaised: "2026-12-01" })).j.deleted === true && (await defects()).length === 0);
    check("odd ids refused", (await pm("POST", `/api/projects/${P}/defects`, { id: "abc", title: "x", dateRaised: "2026-12-01" })).s === 400);

    // The server says no: it's kept, with the reason.
    await page.getByRole("button", { name: "Defect", exact: true }).click();
    await page.getByLabel("Project").selectOption({ label: name });
    await page.getByLabel("What's wrong").fill("Refused");
    await context.route(/\/defects$/, (route) => route.fulfill({ status: 400, json: { error: "Not today" } }));
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Not sent: Not today")).toBeVisible();
    await context.unroute(/\/defects$/);

    // Going back into it and out again leaves it in the queue.
    await page.getByRole("button", { name: /Defect: Refused/ }).click();
    await page.getByRole("button", { name: "Back", exact: true }).click();
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Nothing waiting.")).toBeVisible();
    check("sent", (await defects()).length === 1);

    // Signing out forgets who was here.
    await page.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
    await page.reload();
    await expect(page.getByText(/signed out/)).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally {
    await context.close();
    await pm("DELETE", `/api/projects/${P}`);
  }
});
