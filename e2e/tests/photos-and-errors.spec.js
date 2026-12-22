import { test, expect } from "@playwright/test";
import { API, as, check, open } from "./helpers.js";

// A 2000 x 1500 photo, drawn by the browser: big enough that its preview is smaller.
const bigPhoto = (page) =>
  page.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 2000, height: 1500 });
    const g = c.getContext("2d");
    for (let i = 0; i < 4000; i++) {
      g.fillStyle = `hsl(${(i * 47) % 360} 60% 50%)`;
      g.fillRect((i * 137) % 2000, (i * 91) % 1500, 60, 40);
    }
    return c.toDataURL("image/jpeg", 0.95).split(",")[1];
  });

test("site photos load small, and full size when opened", async ({ browser }) => {
  const admin = await as("admin");
  const project = (await admin("POST", "/api/projects", { name: `E2E photos ${Date.now()}`, status: "DESIGN" })).j.id;
  const visit = (await admin("POST", `/api/projects/${project}/site-visits`, { visitDate: "2026-06-01", location: "Pump house" })).j.id;
  const { context, page, problems } = await open(browser, "admin");
  await page.goto("/login");
  const form = new FormData();
  form.append("photos", new Blob([Buffer.from(await bigPhoto(page), "base64")], { type: "image/jpeg" }), "weir.jpg");
  const [photo] = (await admin("POST", `/api/site-visits/${visit}/photos`, form)).j;

  const asked = [];
  page.on("request", (r) => r.url().includes(photo.id) && asked.push(r.url().split("/").pop()));
  await page.goto(`/projects/${project}?tab=site&section=site-visits`);
  const thumb = page.getByRole("button", { name: /weir\.jpg/ }).first();
  await thumb.scrollIntoViewIfNeeded();
  await expect.poll(() => thumb.locator("img").evaluate((i) => i.naturalWidth)).toBe(640);
  check("only the preview", asked.every((a) => a === "preview"), asked);
  await thumb.click();
  const full = page.locator('img[src$="/file"]');
  await expect.poll(() => full.evaluate((i) => i.naturalWidth)).toBe(2000);
  await expect(page.getByText("Loading the full photo")).toBeHidden();
  check("no problems", !problems.length, problems);

  const size = async (kind) => Number((await admin("GET", `/api/site-visit-photos/${photo.id}/${kind}`)).headers.get("content-length"));
  const [small, whole] = [await size("preview"), await size("file")];
  check("much smaller", small > 0 && small < whole / 4, { small, whole });
  check("signed-out people can't see it", (await fetch(`${API}/api/site-visit-photos/${photo.id}/preview`)).status === 401);
  check("not a picture", (await admin("GET", "/api/attachments/nope/preview")).s === 404);
  await context.close();
});

test("an error on a page reaches the admin once, with a count", async ({ browser }) => {
  const message = `E2E broke ${Date.now().toString(36).replace(/\d/g, "x")}`;
  const crash = async (who) => {
    const { context, page } = await open(browser, who);
    await page.goto("/reports", { waitUntil: "networkidle" });
    const sent = page.waitForResponse("**/api/page-errors");
    await page.evaluate((m) => setTimeout(() => { throw new Error(m); }), message);
    expect((await sent).status()).toBe(204);
    await context.close();
  };
  await crash("a.nguyen");
  await crash("k.fraser"); // a viewer's count too

  const { context, page } = await open(browser, "admin");
  await page.goto("/admin/settings");
  const section = page.getByRole("region", { name: "Page errors" });
  const item = section.getByRole("listitem").filter({ hasText: message });
  await expect(item).toHaveCount(1);
  await expect(item).toContainText("2 times");
  await expect(item).toContainText("/reports");
  await item.getByRole("button", { name: "Mark as fixed" }).click();
  await expect(item).toBeHidden();
  await crash("a.nguyen");
  await page.reload();
  await expect(item).toContainText("3 times");
  await context.close();
  check("members can't read them", (await (await as("a.nguyen"))("GET", "/api/admin/settings/page-errors")).s === 403);
});
