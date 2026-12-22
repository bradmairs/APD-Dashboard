import { test } from "@playwright/test";
import { as, check } from "./helpers.js";

test("turning demo data off and on keeps real projects", async () => {
  const admin = await as("admin");
  const real = (await admin("POST", "/api/projects", { name: "E2E real", status: "DESIGN" })).j;
  const projects = async () => (await admin("GET", "/api/projects")).j;
  check("off", (await admin("PUT", "/api/admin/settings/demo-data", { on: false })).s === 200);
  let now = await projects();
  check("real project kept", now.some((p) => p.id === real.id));
  check("demo projects gone", !now.some((p) => p.isDemo));
  check("on", (await admin("PUT", "/api/admin/settings/demo-data", { on: true })).s === 200);
  now = await projects();
  check("demo projects back", now.filter((p) => p.isDemo).length === 9, now.length);
  await admin("DELETE", `/api/projects/${real.id}`);
});
