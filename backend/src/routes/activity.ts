import { Router } from "express";
import { prisma } from "../prisma";
import { hiddenProjectIds, isProcurementActivity } from "../sectionLocks";

const router = Router();

router.get("/recent", async (req, res) => {
  const hidden = await hiddenProjectIds(req, "procurement");
  const entries = await prisma.activityLog.findMany({
    orderBy: { createdAt: "desc" },
    take: hidden.size ? 100 : 15,
  });
  res.json(entries.filter((e) => !(e.projectId && hidden.has(e.projectId) && isProcurementActivity(e.action))).slice(0, 15));
});

export default router;
