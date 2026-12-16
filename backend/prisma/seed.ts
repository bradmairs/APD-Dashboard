import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
import { DEMO_SETTING_KEY, turnDemoOn } from "../src/demo/demoData";

const prisma = new PrismaClient();

const DEMO_PASSWORD = "ChangeMe123!";

// The sample accounts (all with the password above) are only for a brand-new
// install, so there's someone to sign in as. A server that already has users
// never gets them back: before 5.1.1 they were re-created on every start
// if missing, so a deleted admin@example.com came back with a known password.
async function seedUsers(): Promise<Record<string, string>> {
  const existing = await prisma.user.count();
  if (existing > 0) {
    console.log("Users already exist, not adding the sample accounts.");
    const users = await prisma.user.findMany({ select: { id: true, name: true } });
    return Object.fromEntries(users.map((u) => [u.name, u.id]));
  }
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
  const users = [];
  for (const data of [
    { name: "A. Nguyen", email: "a.nguyen@example.com", passwordHash },
    { name: "S. Patel", email: "s.patel@example.com", passwordHash },
    { name: "J. Wilson", email: "j.wilson@example.com", passwordHash },
    { name: "Admin", email: "admin@example.com", passwordHash, role: "ADMIN" as const },
  ]) {
    users.push(await prisma.user.create({ data }));
  }
  console.log(`Created ${users.length} sample accounts for a new install (password: ${DEMO_PASSWORD}). Change or remove them once you've added your own.`);
  return Object.fromEntries(users.map((u) => [u.name, u.id]));
}

async function main() {
  const userIdByName = await seedUsers();
  const admin = await prisma.user.findFirst({ where: { role: "ADMIN" }, orderBy: { createdAt: "asc" } });

  const count = await prisma.project.count();
  if (count > 0) {
    console.log("Projects already exist, skipping seed.");
    return;
  }
  // A brand-new install starts with the demo data on, so there's something
  // to look at. Once an admin turns it off (Admin settings), the setting is
  // remembered and it never comes back on by itself.
  const demoSetting = await prisma.appSetting.findUnique({ where: { key: DEMO_SETTING_KEY } });
  if (demoSetting) {
    console.log("No projects, and demo data was turned off: leaving the dashboard empty.");
    return;
  }
  const by = admin ? { id: admin.id, name: admin.name } : { id: Object.values(userIdByName)[0] ?? "", name: "Set-up" };
  await turnDemoOn(prisma, by);
  console.log("Demo data created (turn it off in Admin settings).");
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
