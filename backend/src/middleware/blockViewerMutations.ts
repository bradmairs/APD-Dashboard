import { NextFunction, Request, Response } from "express";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

// Unlocking (with the section's password) or re-locking a project section
// changes no data, so viewers may do it too.
const VIEWER_ALLOWED_POSTS = /^\/api\/projects\/[^/]+\/locks\/[a-z-]+\/(unlock|relock)\/?$/;

// Must run after requireAuth (needs req.user already populated). This is the
// real security boundary for the read-only Viewer role — frontend hiding of
// create/edit/delete controls is just a courtesy on top of this.
export function blockViewerMutations(req: Request, res: Response, next: NextFunction) {
  const allowed =
    SAFE_METHODS.has(req.method) ||
    (req.method === "POST" && VIEWER_ALLOWED_POSTS.test(req.originalUrl.split("?")[0]));
  if (req.user?.role === "VIEWER" && !allowed) {
    return res.status(403).json({ error: "Your account has read-only access." });
  }
  next();
}
