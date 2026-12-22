import crypto from "crypto";
import { Router } from "express";
import rateLimit from "express-rate-limit";
import { prisma } from "./prisma";

// Page errors: what went wrong in someone's browser, kept for Admin
// settings. The browser sends them (frontend/src/errorReports.ts).

const KEEP_DAYS = 90;
const MOST_KINDS = 500;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\0/g, "").trim().slice(0, max) : "");

// One error per cause: ids, numbers and quoted names differ from record to
// record, and built file names from version to version.
export function fingerprint(message: string, detail: string): string {
  const where = /([\w.-]+?)(?:-[\w-]{8})?\.js:\d+:\d+/.exec(detail)?.[1] ?? "";
  const same = message.replace(/\bc[a-z0-9]{20,}\b/g, "#").replace(/"[^"]*"|'[^']*'/g, "#").replace(/\d+/g, "#");
  return crypto.createHash("sha256").update(`${same}\n${where}`).digest("hex");
}

// "Edge 143 on Windows" from a browser's long description of itself.
export function browserName(ua: string): string {
  const [, name, version] =
    /(Edg)[A-Za-z]*\/(\d+)/.exec(ua) ?? /(OPR|Firefox|FxiOS|CriOS)\/(\d+)/.exec(ua) ?? /(Chrome)\/(\d+)/.exec(ua) ?? /(Safari)/.exec(ua)?.concat(/Version\/(\d+)/.exec(ua)?.[1] ?? "") ?? [];
  const names: Record<string, string> = { Edg: "Edge", OPR: "Opera", FxiOS: "Firefox", CriOS: "Chrome" };
  const on = /iPhone|iPad/.exec(ua)?.[0] ?? (/Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "");
  return [name ? `${names[name] ?? name} ${version}`.trim() : "Unknown browser", on && `on ${on}`].filter(Boolean).join(" ");
}

export const pageErrorsRouter = Router();

pageErrorsRouter.post(
  "/",
  // Ones over the limit are dropped quietly: nobody is waiting for the answer.
  rateLimit({ windowMs: 60_000, limit: 20, keyGenerator: (req) => req.user!.sub, handler: (_req, res) => void res.status(204).send() }),
  async (req, res) => {
    const message = text(req.body.message, 500);
    if (!message) return res.status(400).json({ error: "Send a message" });
    const detail = text(req.body.detail, 6000) || null;
    const seen = {
      message,
      detail,
      page: text(req.body.page, 300) || "Unknown",
      appVersion: text(req.body.appVersion, 20) || "Unknown",
      browser: browserName(req.get("user-agent") ?? ""),
      userName: req.user!.name,
      lastSeenAt: new Date(),
      resolvedAt: null,
    };
    const key = { fingerprint: fingerprint(message, detail ?? "") };
    if ((await prisma.pageError.count()) >= MOST_KINDS && !(await prisma.pageError.findUnique({ where: key }))) return res.status(204).send();
    await prisma.pageError.upsert({ where: key, create: { ...key, ...seen }, update: { ...seen, count: { increment: 1 } } });
    res.status(204).send();
  }
);

// Under /api/admin/settings, so admins only.
export const pageErrorsAdminRouter = Router();

pageErrorsAdminRouter.get("/", async (_req, res) => {
  res.json(await prisma.pageError.findMany({ orderBy: { lastSeenAt: "desc" }, take: 200 }));
});

// PUT { resolved: true | false }. It comes back by itself if it happens again.
pageErrorsAdminRouter.put("/:id", async (req, res) => {
  if (typeof req.body.resolved !== "boolean") return res.status(400).json({ error: "Send resolved: true or false" });
  res.json(await prisma.pageError.update({ where: { id: req.params.id }, data: { resolvedAt: req.body.resolved ? new Date() : null } }));
});

export async function forgetOldPageErrors(now = new Date()) {
  await prisma.pageError.deleteMany({ where: { lastSeenAt: { lt: new Date(now.getTime() - KEEP_DAYS * 86_400_000) } } });
}
