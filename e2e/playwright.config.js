import { defineConfig } from "@playwright/test";

// Runs the real app (built API, built frontend, its own database) in a
// browser. See README.md. It only ever touches the database in DATABASE_URL,
// which must be one made for testing: tests add, change and delete records.
const DATABASE_URL = process.env.E2E_DATABASE_URL ?? "postgresql://apd:apd@localhost:5432/apd_e2e";
if (!/e2e|test/i.test(new URL(DATABASE_URL).pathname)) {
  throw new Error("E2E_DATABASE_URL must name a test database (with e2e or test in its name).");
}
const env = { DATABASE_URL, JWT_SECRET: "e2e-only", PORT: "4010", PUBLIC_APP_URL: "http://localhost:5174", NODE_ENV: "test" };

export default defineConfig({
  testDir: "tests",
  timeout: 90_000,
  // The tests share one database, so files run side by side only where they
  // use their own projects. Two at once is what a CI machine copes with.
  workers: 2,
  retries: 0,
  reporter: process.env.CI ? [["github"], ["list"]] : "list",
  use: { baseURL: "http://localhost:5174", trace: "off" },
  projects: [
    { name: "app", testIgnore: /demo-data/ },
    // Switches the demo data off and on, which would pull it out from under
    // the others: runs last, on its own.
    { name: "demo-data", testMatch: /demo-data/, dependencies: ["app"] },
  ],
  webServer: [
    {
      command: "npx prisma migrate deploy && npx prisma db seed && node dist/index.js",
      cwd: "../backend",
      env,
      url: "http://localhost:4010/api/health",
      timeout: 120_000,
    },
    {
      command: "npx vite preview --port 5174 --strictPort",
      cwd: "../frontend",
      env: { API_URL: "http://localhost:4010" },
      url: "http://localhost:5174",
    },
  ],
});
