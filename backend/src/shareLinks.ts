import crypto from "crypto";

// Contractor share links (5.3): one link answers one RFI or one defect.
// The token is only ever shown once, when the link is made; the database
// keeps a SHA-256 hash, so a database copy can't be used to open links.

export const SHARE_ENTITY_TYPES = ["rfi", "defect"] as const;
export type ShareEntityType = (typeof SHARE_ENTITY_TYPES)[number];

export const SHARE_DAYS = [7, 14, 30, 60];
export const DEFAULT_SHARE_DAYS = 14;
export const MAX_RESPONSE_FILES = 5;

export function newShareToken(): { token: string; hash: string } {
  const token = crypto.randomBytes(32).toString("base64url");
  return { token, hash: hashShareToken(token) };
}

export function hashShareToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

// A token is 43 base64url characters; anything else is rejected before it
// reaches the database.
export function looksLikeToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{43}$/.test(token);
}

export type ShareLinkState = "active" | "expired" | "revoked";
export function shareLinkState(link: { expiresAt: Date; revokedAt: Date | null }, now = new Date()): ShareLinkState {
  if (link.revokedAt) return "revoked";
  if (link.expiresAt.getTime() <= now.getTime()) return "expired";
  return "active";
}

export function shareUrl(token: string): string | null {
  const base = process.env.PUBLIC_APP_URL?.replace(/\/+$/, "");
  return base ? `${base}/share/${token}` : null;
}
