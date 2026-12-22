import { NextFunction, Request, Response, Router } from "express";
import bcrypt from "bcryptjs";
import rateLimit from "express-rate-limit";
import { prisma } from "../prisma";
import { upload } from "../upload";
import { endContractorSession, requireContractor, startContractorSession } from "../contractorSession";
import { SharedTarget, saveResponse, sendSharedFile, sharedRecord } from "../sharedRecords";
import { MAX_RESPONSE_FILES, hashShareToken, looksLikeToken } from "../shareLinks";

// The contractor portal, mounted at /api/contractor outside requireAuth. A
// contractor sees the payment claims on their own contracts, and the RFIs and
// defects shared with them on those contracts' projects. Nothing else here
// reads anything else: no budgets, notes, risks, tenders or other contractors.
const router = Router();

const limiter = (limit: number, message: string, extra = {}) =>
  rateLimit({ windowMs: 15 * 60 * 1000, limit, standardHeaders: true, legacyHeaders: false, message: { error: message }, ...extra });
router.use(limiter(600, "Too many requests. Try again in a few minutes."));
const tooManyTries = "Too many tries. Wait 15 minutes, then try again.";
const signInLimits = [
  limiter(20, tooManyTries, { skipSuccessfulRequests: true }),
  // And per account, from anywhere.
  limiter(10, tooManyTries, { skipSuccessfulRequests: true, keyGenerator: (req: Request) => `account ${String(req.body.email).trim().toLowerCase()}` }),
];
const respondLimiter = limiter(30, "Too many responses. Try again in a few minutes.");

export const MIN_CONTRACTOR_PASSWORD = 12;
// Compared with when there's no such account, so both take as long.
const NO_ACCOUNT = bcrypt.hashSync("no such account", 10);

router.post("/sign-in", signInLimits, async (req: Request, res: Response) => {
  const { email, password } = req.body as Record<string, unknown>;
  if (typeof email !== "string" || typeof password !== "string") return res.status(400).json({ error: "Enter your email and password." });
  const account = await prisma.contractorAccount.findUnique({ where: { email: email.trim().toLowerCase() } });
  const right = await bcrypt.compare(password, account?.passwordHash ?? NO_ACCOUNT);
  if (!account?.active || !account.passwordHash || !right) return res.status(401).json({ error: "That email and password don't match an account." });
  await prisma.contractorAccount.update({ where: { id: account.id }, data: { lastSignInAt: new Date() } });
  startContractorSession(res, account);
  res.json({ ok: true });
});

router.post("/sign-out", (_req, res) => {
  endContractorSession(res);
  res.status(204).send();
});

// Setting a password from the one-time link GVW sends.
async function setupAccount(token: unknown) {
  if (!looksLikeToken(token)) return null;
  const account = await prisma.contractorAccount.findUnique({ where: { setupTokenHash: hashShareToken(token) } });
  return account?.active && account.setupExpiresAt && account.setupExpiresAt > new Date() ? account : null;
}
const LINK_OVER = "This link has expired or has already been used. Ask GVW for a new one.";

router.get("/setup/:token", async (req, res) => {
  const account = await setupAccount(req.params.token);
  if (!account) return res.status(410).json({ error: LINK_OVER });
  res.json({ company: account.company, contactName: account.contactName, email: account.email, minPassword: MIN_CONTRACTOR_PASSWORD });
});

router.post("/setup/:token", async (req, res) => {
  const { password } = req.body as Record<string, unknown>;
  if (typeof password !== "string" || password.length < MIN_CONTRACTOR_PASSWORD) {
    return res.status(400).json({ error: `Use at least ${MIN_CONTRACTOR_PASSWORD} characters.` });
  }
  const account = await setupAccount(req.params.token);
  if (!account) return res.status(410).json({ error: LINK_OVER });
  // The link works once, even if two people press the button together.
  const used = await prisma.contractorAccount.updateMany({
    where: { id: account.id, setupTokenHash: account.setupTokenHash },
    data: { passwordHash: await bcrypt.hash(password, 10), setupTokenHash: null, setupExpiresAt: null, sessionEpoch: { increment: 1 }, lastSignInAt: new Date() },
  });
  if (used.count === 0) return res.status(410).json({ error: LINK_OVER });
  startContractorSession(res, (await prisma.contractorAccount.findUnique({ where: { id: account.id } }))!);
  res.json({ ok: true });
});

router.use(requireContractor);

// The contracts this account covers, and so the projects.
const contractsOf = (contractorId: string) =>
  prisma.contractRecord.findMany({
    where: { portalAccess: { some: { contractorId } } },
    select: { id: true, projectId: true, partyName: true, contractNumber: true, project: { select: { id: true, name: true, projectManager: true } } },
    orderBy: { createdAt: "asc" },
  });

router.get("/records", async (req, res) => {
  const me = req.contractor!;
  const contracts = await contractsOf(me.id);
  const projectId = { in: contracts.map((c) => c.projectId) };
  const [rfis, defects, claims] = await Promise.all([
    prisma.rfi.findMany({
      where: { contractorId: me.id, projectId },
      select: { id: true, projectId: true, rfiNumber: true, subject: true, status: true, dateRaised: true, dateRequired: true },
      orderBy: { dateRaised: "desc" },
    }),
    prisma.defectItem.findMany({
      where: { contractorId: me.id, projectId },
      select: { id: true, projectId: true, title: true, location: true, status: true, dateRaised: true, dueDate: true },
      orderBy: { dateRaised: "desc" },
    }),
    prisma.paymentClaim.findMany({
      where: { contractId: { in: contracts.map((c) => c.id) } },
      select: { id: true, contractId: true, projectId: true, claimNumber: true, periodEnding: true, claimedAmount: true, certifiedAmount: true, status: true, dateSubmitted: true, dateCertified: true, datePaid: true },
      orderBy: { dateSubmitted: "desc" },
    }),
  ]);
  const projects = [...new Map(contracts.map((c) => [c.projectId, c.project])).values()].sort((a, b) => a.name.localeCompare(b.name));
  res.set("Cache-Control", "no-store");
  res.json({
    company: me.company,
    contactName: me.contactName,
    projects: projects.map((p) => ({
      id: p.id,
      name: p.name,
      contact: p.projectManager,
      contracts: contracts.filter((c) => c.projectId === p.id).map((c) => ({ id: c.id, number: c.contractNumber, name: c.partyName })),
      rfis: rfis.filter((r) => r.projectId === p.id),
      defects: defects.filter((d) => d.projectId === p.id),
      claims: claims
        .filter((c) => c.projectId === p.id)
        // What GVW will certify is only theirs to see once it's certified.
        .map((c) => ({ ...c, certifiedAmount: c.status === "CERTIFIED" || c.status === "PAID" ? c.certifiedAmount : null })),
    })),
  });
});

type RecordRequest = Request<{ type: string; recordId: string; attachmentId?: string; id?: string }> & { target?: SharedTarget };

// An RFI or defect shared with this contractor, on a project they still have
// a contract on. Anything else doesn't exist, as far as they can tell.
async function theirRecord(req: RecordRequest, res: Response, next: NextFunction) {
  const { type, recordId } = req.params;
  const where = {
    id: recordId,
    contractorId: req.contractor!.id,
    projectId: { in: (await contractsOf(req.contractor!.id)).map((c) => c.projectId) },
  };
  const select = { projectId: true };
  const found = type === "rfi" ? await prisma.rfi.findFirst({ where, select }) : type === "defect" ? await prisma.defectItem.findFirst({ where, select }) : null;
  if (!found) return res.status(404).json({ error: "This record is no longer available." });
  req.target = { entityType: type, entityId: recordId, projectId: found.projectId };
  // The upload storage files into the project's folder by req.params.id.
  req.params.id = found.projectId;
  next();
}

// How their responses are signed. The company is part of it, so if a record
// moves to another contractor, they don't see the first one's.
const via = (req: RecordRequest) => `(${req.contractor!.company}, contractor portal)`;

router.get("/records/:type/:recordId", theirRecord, async (req: RecordRequest, res) => {
  const record = await sharedRecord(req.target!, via(req));
  if (!record) return res.status(404).json({ error: "This record is no longer available." });
  res.set("Cache-Control", "no-store");
  res.json(record);
});

router.get("/records/:type/:recordId/files/:attachmentId", theirRecord, (req: RecordRequest, res) => sendSharedFile(req.target!, req.params.attachmentId!, res));

router.post("/records/:type/:recordId/respond", respondLimiter, theirRecord, upload.array("files", MAX_RESPONSE_FILES), async (req: RecordRequest, res) => {
  await saveResponse(req.target!, `${req.contractor!.contactName} ${via(req)}`, [], req, res);
});

export default router;
