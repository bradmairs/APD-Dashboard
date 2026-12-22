import { describe, expect, it } from "vitest";
import { worthReporting } from "./errorReports";

describe("worthReporting", () => {
  it("keeps faults in the dashboard", () => {
    expect(worthReporting("Cannot read properties of undefined (reading 'map')", "at x (https://dash/assets/a.js:1:2)")).toBe(true);
    expect(worthReporting("Something went wrong. Please try again.", "")).toBe(true);
  });
  it("leaves out what isn't one", () => {
    for (const m of ["", "Script error.", "Failed to fetch", "Load failed", "NetworkError when attempting to fetch resource.", "Not authenticated", "Failed to fetch dynamically imported module: https://dash/a.js", "ResizeObserver loop completed with undelivered notifications."])
      expect(worthReporting(m, ""), m).toBe(false);
    expect(worthReporting("x is null", "at chrome-extension://abc/content.js:1:1")).toBe(false);
  });
});
