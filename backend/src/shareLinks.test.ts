import { describe, expect, it } from "vitest";
import { hashShareToken, looksLikeToken, newShareToken, shareLinkState } from "./shareLinks";

describe("contractor share links", () => {
  it("makes long random tokens and stores only a hash", () => {
    const a = newShareToken();
    const b = newShareToken();
    expect(a.token).toHaveLength(43);
    expect(looksLikeToken(a.token)).toBe(true);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(hashShareToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });

  it("rejects anything that isn't a token shape", () => {
    expect(looksLikeToken("abc")).toBe(false);
    expect(looksLikeToken("../../etc/passwd".padEnd(43, "x"))).toBe(false);
    expect(looksLikeToken(undefined)).toBe(false);
  });

  it("knows when a link is expired or withdrawn", () => {
    const now = new Date("2026-12-16T00:00:00Z");
    expect(shareLinkState({ expiresAt: new Date("2026-12-20T00:00:00Z"), revokedAt: null }, now)).toBe("active");
    expect(shareLinkState({ expiresAt: new Date("2026-12-15T00:00:00Z"), revokedAt: null }, now)).toBe("expired");
    expect(shareLinkState({ expiresAt: new Date("2026-12-20T00:00:00Z"), revokedAt: now }, now)).toBe("revoked");
  });
});
