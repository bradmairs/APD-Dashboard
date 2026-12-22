import { describe, expect, it } from "vitest";
import { sessionSignal } from "./sessionWatch";
import { isMissingChunk } from "./components/ErrorBoundary";

describe("sessionSignal", () => {
  it("spots an ended session", () => {
    expect(sessionSignal("/api/projects", 401)).toBe(true);
    expect(sessionSignal("https://x.test/api/batch?p=1", 401)).toBe(true);
  });
  it("ignores wrong passwords and shared pages", () => {
    expect(sessionSignal("/api/auth/change-password", 401)).toBeNull();
    expect(sessionSignal("/api/auth/login", 401)).toBeNull();
    expect(sessionSignal("/api/share/abc", 401)).toBeNull();
    expect(sessionSignal("/assets/a.js", 200)).toBeNull();
    // The contractor portal has its own sign-in; the staff page beside it does not.
    expect(sessionSignal("/api/contractor/records", 401)).toBeNull();
    expect(sessionSignal("/api/contractors", 401)).toBe(true);
  });
  it("clears once requests work again", () => {
    expect(sessionSignal("/api/projects", 200)).toBe(false);
    expect(sessionSignal("/api/projects", 500)).toBeNull();
    expect(sessionSignal("/api/auth/me", 200)).toBe(false);
  });
});

describe("isMissingChunk", () => {
  it("recognises each browser's wording", () => {
    expect(isMissingChunk(new Error("Failed to fetch dynamically imported module: /assets/a.js"))).toBe(true);
    expect(isMissingChunk(new Error("error loading dynamically imported module"))).toBe(true);
    expect(isMissingChunk(new Error("Importing a module script failed."))).toBe(true);
    expect(isMissingChunk(new Error("x is undefined"))).toBe(false);
  });
});
