import crypto from "crypto";
import { CookieOptions, NextFunction, Request, Response } from "express";
import { ContractorAccount } from "@prisma/client";
import jwt from "jsonwebtoken";
import { COOKIE_NAME } from "./auth";
import { prisma } from "./prisma";

// Contractor sign-ins. Deliberately nothing like a staff session: its own
// cookie (only sent to /api/contractor), its own signing key, and accounts in
// their own table. A contractor's token means nothing to requireAuth, and a
// staff one means nothing here.
const KEY = crypto.createHmac("sha256", process.env.JWT_SECRET!).update("contractor-portal").digest();
const COOKIE = `${COOKIE_NAME}_contractor`;
const HOURS = 12;
const options: CookieOptions = { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/api/contractor" };

declare global {
  namespace Express {
    interface Request {
      contractor?: ContractorAccount;
    }
  }
}

export function startContractorSession(res: Response, account: ContractorAccount) {
  const token = jwt.sign({ sub: account.id, epoch: account.sessionEpoch }, KEY, { expiresIn: `${HOURS}h` });
  res.cookie(COOKIE, token, { ...options, maxAge: HOURS * 60 * 60 * 1000 });
}

export const endContractorSession = (res: Response) => res.clearCookie(COOKIE, options);

export async function requireContractor(req: Request<any>, res: Response, next: NextFunction) {
  let payload: { sub?: string; epoch?: number } = {};
  try {
    payload = jwt.verify(req.cookies?.[COOKIE] ?? "", KEY, { algorithms: ["HS256"] }) as typeof payload;
  } catch {
    return res.status(401).json({ error: "Sign in to continue." });
  }
  // Looked up every time, so turning an account off works straight away.
  const account = await prisma.contractorAccount.findUnique({ where: { id: String(payload.sub) } });
  if (!account?.active || account.sessionEpoch !== payload.epoch) {
    endContractorSession(res);
    return res.status(401).json({ error: "Sign in to continue." });
  }
  req.contractor = account;
  next();
}
