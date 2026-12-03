import { describe, expect, it, vi } from "vitest";

// auth.ts needs the secret at import time, before the imports below run.
vi.hoisted(() => {
  process.env.JWT_SECRET = "test-secret";
});

import type { Request, Response } from "express";
import { UNLOCK_COOKIE, grantKey, grantsFor, writeGrants } from "./sectionLocks";
import { blockViewerMutations } from "./middleware/blockViewerMutations";


function fakeRes() {
  const cookies: Record<string, string | null> = {};
  const res = {
    cookie: (name: string, value: string) => {
      cookies[name] = value;
      return res;
    },
    clearCookie: (name: string) => {
      cookies[name] = null;
      return res;
    },
  } as unknown as Response;
  return { res, cookies };
}

const user = (sub: string, role = "MEMBER") => ({ sub, name: sub, role }) as Request["user"];

describe("section unlock grants", () => {
  it("round-trips grants for the same user only", () => {
    const { res, cookies } = fakeRes();
    writeGrants({ user: user("u1") } as Request, res, new Set([grantKey("p1", "procurement")]));
    const token = cookies[UNLOCK_COOKIE]!;
    expect(grantsFor({ user: user("u1"), cookies: { [UNLOCK_COOKIE]: token } } as unknown as Request).has("p1:procurement")).toBe(true);
    // Another user's browser can't reuse it.
    expect(grantsFor({ user: user("u2"), cookies: { [UNLOCK_COOKIE]: token } } as unknown as Request).size).toBe(0);
    // Tampered tokens are ignored.
    expect(grantsFor({ user: user("u1"), cookies: { [UNLOCK_COOKIE]: token + "x" } } as unknown as Request).size).toBe(0);
  });

  it("clears the cookie when nothing is unlocked", () => {
    const { res, cookies } = fakeRes();
    writeGrants({ user: user("u1") } as Request, res, new Set());
    expect(cookies[UNLOCK_COOKIE]).toBeNull();
  });
});

describe("viewer guard", () => {
  function run(method: string, url: string) {
    let status = 0;
    let passed = false;
    const res = { status: (s: number) => ((status = s), { json: () => undefined }) } as unknown as Response;
    blockViewerMutations({ method, originalUrl: url, user: user("v", "VIEWER") } as Request, res, () => (passed = true));
    return passed ? 200 : status;
  }
  it("lets viewers unlock and re-lock, nothing else", () => {
    expect(run("POST", "/api/projects/abc/locks/procurement/unlock")).toBe(200);
    expect(run("POST", "/api/projects/abc/locks/procurement/relock")).toBe(200);
    expect(run("PUT", "/api/projects/abc/locks/procurement")).toBe(403);
    expect(run("POST", "/api/projects/abc/locks/procurement/admin-unlock")).toBe(403);
    expect(run("POST", "/api/projects/abc/risks")).toBe(403);
  });
});
