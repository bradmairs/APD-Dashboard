import { Router } from "express";
import { ContractorAccount } from "@prisma/client";
import { prisma } from "../prisma";
import { logActivity } from "../activityLog";
import { requireAdmin } from "../middleware/requireAdmin";
import { newShareToken } from "../shareLinks";

// GVW's side of the contractor portal, at /api/contractors: anyone can see
// who an RFI or defect could be shared with; admins manage the accounts.
const router = Router();
const SETUP_DAYS = 7;

// ?projectId=: the contractors with a contract on that project.
router.get("/options", async (req, res) => {
  const projectId = String(req.query.projectId ?? "");
  const found = await prisma.contractorAccount.findMany({
    where: { access: { some: { contract: { projectId } } } },
    select: { id: true, company: true, active: true },
    orderBy: { company: "asc" },
  });
  res.json(found);
});

router.use(requireAdmin);

const include = { access: { include: { contract: { select: { id: true, partyName: true, contractNumber: true, project: { select: { id: true, name: true } } } } } } };

async function list() {
  const accounts = await prisma.contractorAccount.findMany({ include, orderBy: [{ active: "desc" }, { company: "asc" }] });
  return accounts.map((a) => ({
    id: a.id,
    company: a.company,
    contactName: a.contactName,
    email: a.email,
    active: a.active,
    isDemo: a.isDemo,
    hasPassword: !!a.passwordHash,
    setupPending: !!a.setupExpiresAt && a.setupExpiresAt > new Date(),
    lastSignInAt: a.lastSignInAt,
    contracts: a.access.map((x) => x.contract),
  }));
}

router.get("/", async (_req, res) => {
  res.json(await list());
});

// Every contract, to choose from.
router.get("/contracts", async (_req, res) => {
  res.json(
    await prisma.contractRecord.findMany({
      select: { id: true, partyName: true, contractNumber: true, project: { select: { id: true, name: true } } },
      orderBy: [{ project: { name: "asc" } }, { partyName: "asc" }],
    })
  );
});

// A link for them to set their password, shown once.
async function setupLink(account: ContractorAccount) {
  const { token, hash } = newShareToken();
  await prisma.contractorAccount.update({ where: { id: account.id }, data: { setupTokenHash: hash, setupExpiresAt: new Date(Date.now() + SETUP_DAYS * 86400000) } });
  return { path: `/contractor/setup/${token}`, base: process.env.PUBLIC_APP_URL?.replace(/\/+$/, "") || null, days: SETUP_DAYS };
}

// Company, name and email from the form, or what's wrong with them.
async function details(body: Record<string, unknown>, id?: string) {
  const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const data = { company: text(body.company, 120), contactName: text(body.contactName, 120), email: text(body.email, 200).toLowerCase() };
  if (!data.company || !data.contactName) return { error: "Add the company and the person's name." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) return { error: "That email address isn't valid." };
  // Their responses are told apart by company (contractorPortal.ts).
  const same = await prisma.contractorAccount.findFirst({
    where: { id: { not: id }, OR: [{ email: data.email }, { company: { equals: data.company, mode: "insensitive" } }] },
  });
  if (same) return { error: same.email === data.email ? "That email already has a portal account." : `${same.company} already has a portal account.` };
  return { data };
}

router.post("/", async (req, res) => {
  const { data, error } = await details(req.body);
  if (!data) return res.status(400).json({ error });
  const account = await prisma.contractorAccount.create({ data: { ...data, createdByName: req.user!.name } });
  await logActivity({ projectId: null, projectName: "Contractor portal", userId: req.user!.sub, userName: req.user!.name, action: `added ${account.company} to the contractor portal` });
  res.status(201).json({ id: account.id, setup: await setupLink(account), accounts: await list() });
});

router.param("id", async (req, res, next, id) => {
  const account = await prisma.contractorAccount.findUnique({ where: { id } });
  if (!account) return res.status(404).json({ error: "Not found" });
  res.locals.account = account;
  next();
});

router.put("/:id", async (req, res) => {
  const { data, error } = await details(req.body, req.params.id);
  if (!data) return res.status(400).json({ error });
  await prisma.contractorAccount.update({ where: { id: req.params.id }, data });
  res.json(await list());
});

// Turning an account off signs it out everywhere and ends any setup link.
router.put("/:id/active", async (req, res) => {
  const { active } = req.body as { active?: unknown };
  if (typeof active !== "boolean") return res.status(400).json({ error: "Send active: true or false" });
  await prisma.contractorAccount.update({
    where: { id: req.params.id },
    data: { active, ...(active ? {} : { sessionEpoch: { increment: 1 }, setupTokenHash: null, setupExpiresAt: null }) },
  });
  const { company } = res.locals.account as ContractorAccount;
  await logActivity({ projectId: null, projectName: "Contractor portal", userId: req.user!.sub, userName: req.user!.name, action: `turned ${company}'s contractor portal account ${active ? "on" : "off"}` });
  res.json(await list());
});

router.post("/:id/setup-link", async (_req, res) => {
  const account = res.locals.account as ContractorAccount;
  if (!account.active) return res.status(400).json({ error: "Turn the account on first." });
  res.status(201).json({ setup: await setupLink(account), accounts: await list() });
});

// PUT { contractIds, shareOpen }: the contracts they cover. shareOpen also
// shares what's already open and assigned to them by name on newly added
// projects; everything else is shared one at a time from its own form.
router.put("/:id/contracts", async (req, res) => {
  const { contractIds, shareOpen } = req.body as { contractIds?: unknown; shareOpen?: unknown };
  if (!Array.isArray(contractIds) || contractIds.length > 500 || !contractIds.every((c) => typeof c === "string")) return res.status(400).json({ error: "Choose the contracts" });
  const account = res.locals.account as ContractorAccount;
  const [contracts, before] = await Promise.all([
    prisma.contractRecord.findMany({ where: { id: { in: contractIds } }, select: { id: true, partyName: true, project: { select: { id: true, name: true } } } }),
    prisma.contractorAccess.findMany({ where: { contractorId: account.id }, include: { contract: { select: { partyName: true, project: { select: { id: true, name: true } } } } } }),
  ]);
  if (contracts.length !== new Set(contractIds).size) return res.status(400).json({ error: "One of those contracts no longer exists." });
  const added = contracts.filter((c) => !before.some((b) => b.contractId === c.id));
  const removed = before.filter((b) => !contractIds.includes(b.contractId));
  await prisma.$transaction([
    prisma.contractorAccess.deleteMany({ where: { id: { in: removed.map((r) => r.id) } } }),
    prisma.contractorAccess.createMany({ data: added.map((c) => ({ contractorId: account.id, contractId: c.id })), skipDuplicates: true }),
  ]);
  let shared = 0;
  if (shareOpen === true && added.length) {
    const projectId = { in: added.map((c) => c.project.id) };
    const theirs = { equals: account.company, mode: "insensitive" as const };
    const [r, d] = await prisma.$transaction([
      prisma.rfi.updateMany({ where: { projectId, contractorId: null, status: "OPEN", raisedTo: theirs }, data: { contractorId: account.id } }),
      prisma.defectItem.updateMany({ where: { projectId, contractorId: null, status: { not: "VERIFIED" }, assignedTo: theirs }, data: { contractorId: account.id } }),
    ]);
    shared = r.count + d.count;
  }
  for (const [rows, verb] of [[added.map((c) => c), "gave"], [removed.map((r) => r.contract), "ended"]] as const) {
    for (const c of rows) {
      await logActivity({
        projectId: c.project.id,
        projectName: c.project.name,
        userId: req.user!.sub,
        userName: req.user!.name,
        action: verb === "gave" ? `gave ${account.company} contractor portal access to the ${c.partyName} contract` : `ended ${account.company}'s contractor portal access to the ${c.partyName} contract`,
      });
    }
  }
  res.json({ accounts: await list(), shared });
});

export default router;
