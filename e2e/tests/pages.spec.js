import { test, expect } from "@playwright/test";
import { as, check, northvale, open } from "./helpers.js";

// Every page, for each kind of account, in light, dark and phone size:
// no script errors, failed requests, sideways scrolling or broken figures.
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const TABS = ["overview", "schedule", "budget", "procurement", "quality", "site", "monthly-reporting", "gateways", "history"];
const SHARED = ["/", "/recycle-bin", "/reports", "/capital-works", "/capital-works?view=month", "/approvals", "/tenders", "/gateways", "/auditing", "/lessons-learned", "/tool-suggestions", "/task-templates", "/site", "/nowhere"];

for (const [label, who, options] of [
  ["admin", "admin", {}],
  ["member, dark", "a.nguyen", { colorScheme: "dark" }],
  ["member, phone", "s.patel", PHONE],
  ["viewer, phone", "viewer", PHONE],
]) {
  test(label, async ({ browser }) => {
    const call = await as("admin");
    if (who === "viewer") {
      await call("POST", "/api/users", { name: "Page Viewer", email: "viewer@example.com", password: "ChangeMe123!", role: "VIEWER" });
    }
    const P = await northvale(call);
    const report = (await call("GET", `/api/projects/${P}/reports`)).j[0];
    const tenders = (await call("GET", `/api/projects/${P}/tender-packages`)).j;
    const { context, page, problems } = await open(browser, who, options);
    const paths = [
      ...SHARED,
      ...(who === "admin" ? ["/admin/settings", "/admin/users", "/admin/contractors"] : []),
      ...TABS.map((t) => `/projects/${P}?tab=${t}`),
      `/projects/${P}/summary`,
      `/projects/${P}/closeout-report`,
      ...tenders.map((t) => `/projects/${P}/tenders/${t.id}/report`),
      `/projects/${P}/reports/${report.id}`,
    ];
    for (const path of paths) {
      await page.goto(path, { waitUntil: "networkidle" });
      const seen = await page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - innerWidth,
        length: document.body.innerText.length,
        broken: /.{0,40}(\bNaN\b|undefined|\[object|Invalid Date|Infinity).{0,40}/.exec(document.body.innerText)?.[0],
      }));
      check(`${path} scrolls sideways`, seen.sideways <= 1, String(seen.sideways));
      check(`${path} is blank`, seen.length >= 60);
      check(`${path} shows a broken value`, !seen.broken, seen.broken);
      if (who === "viewer" && path.includes("tab=")) {
        check(`${path} has no add buttons for viewers`, (await page.getByText(/^\+ New/).filter({ visible: true }).count()) === 0);
      }
    }
    expect(problems).toEqual([]);
    await context.close();
  });
}
