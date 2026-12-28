import bcrypt from "bcryptjs";
import { Prisma, PrismaClient } from "@prisma/client";
import { DemoContext, DemoUsers, Person, activity, cashFlow, day, endorsedGateway, milestones, monthlyReports, pdfAttachment, siteVisit, sizing, trackerDocs, DEMO_CRITERIA, demoPanel, demoScores } from "./builders";
import { NORTHVALE, buildNorthvale } from "./northvale";

export type { DemoContext, DemoUsers };

// The demo projects, one in every status, each showing the parts of the
// dashboard that matter at that stage. Northvale (in construction) has
// something in every register.

export interface DemoProjectSpec {
  manager: keyof DemoUsers;
  project: Omit<Prisma.ProjectUncheckedCreateInput, "projectManager" | "projectManagerId" | "createdById" | "isDemo">;
  build: (c: DemoContext) => Promise<void>;
}

// The five sample projects that installs before 5.2 were seeded with,
// matched exactly so they become part of the demo rather than duplicates.
export const LEGACY_SAMPLE_PROJECTS = [
  NORTHVALE,
  { name: "Eastbrook Trunk Main Renewal", description: "Replacement of an ageing trunk main along Main Road (demo data)." },
  { name: "Westfield Pump Station Refurbishment", description: "Refurbishment of a sewage pump station (demo data)." },
  { name: "Southridge Reservoir Roof Replacement", description: "Replace a corroded reservoir roof structure (demo data)." },
  { name: "Hillcrest Depot Office Refit", description: "Refit of a depot office building for crew facilities (demo data)." },
];

// The procurement section of Eastbrook is password locked in the demo.
export const DEMO_LOCK_PASSWORD = "demo";

const STANDARD_MILESTONES = (o: number, done: number, pct: number): [string, number, number, number | null, number, string?][] => {
  const names = ["Design Consultancy Award", "Concept Design", "Functional Design", "Detailed Design", "Construction Tender Award", "Construction"];
  return names.map((n, i) => {
    const when = o + i * 90;
    return [n, when, when + (i >= done ? 14 : 0), i < done ? when + (i % 2 ? 7 : 0) : null, i < done ? 100 : i === done ? pct : 0];
  });
};

async function simpleReport(c: DemoContext, author: Person, budgetHealth: "Green" | "Yellow" | "Red", comment: string) {
  await monthlyReports(c, [1], {
    logged: 1,
    author,
    extra: (r) => {
      r.projectDirectorTitle = "Manager Project Delivery";
      r.projectSponsorTitle = "General Manager Operations";
      r.businessCaseDoc = "DOC25/" + String(10000 + (c.project.name.length * 731) % 89999);
      r.budgetApprovalDoc = "DOC26/" + String(10000 + (c.project.name.length * 977) % 89999);
      r.corporatePlanApproved = Number(c.project.budget ?? 0) * 0.4;
      r.budgetHealth = budgetHealth;
      r.budgetComments = budgetHealth === "Green" ? "" : comment;
      r.scheduleHealth = "Green";
      r.documents = r.documents.map((d, i) => ({ ...d, reference: i < 3 ? `DOC26/${String(30000 + i * 1777 + c.project.name.length)}` : d.reference }));
    },
  });
}

export function demoProjects(now: Date): DemoProjectSpec[] {
  const d = (n: number) => day(now, n);
  return [
    {
      manager: "nguyen",
      project: {
        ...NORTHVALE, assetType: "Treatment Plant", status: "CONSTRUCTION", projectNumber: "BP-30214", bpRefNo: "BP-30214",
        projectDirector: "R. Thompson", projectSponsor: "General Manager Operations", location: "Northvale", contractor: "Example Civil Pty Ltd",
        consultant: "Riverside Engineering Consultants", trimFolder: "FOL/24/1182", budget: 8500000, latestApprovedBudget: 8900000,
        contingency: 450000, contractValue: 7120000, startDate: d(-600), targetCompletionDate: d(171),
      },
      build: buildNorthvale,
    },
    {
      manager: "patel",
      project: {
        name: "Eastbrook Trunk Main Renewal", description: "Replacement of an ageing trunk main along Main Road (demo data).",
        assetType: "Pipeline", status: "TENDER", projectNumber: "BP-30388", bpRefNo: "BP-30388", projectDirector: "R. Thompson",
        projectSponsor: "General Manager Infrastructure", location: "Eastbrook", consultant: "Riverside Engineering Consultants",
        budget: 2100000, latestApprovedBudget: 2100000, contingency: 180000, startDate: d(-420), targetCompletionDate: d(400),
      },
      build: async (c) => {
        const { prisma, project: p, users: u, now } = c;
        const P = { projectId: p.id };
        const pm = u.patel;
        await milestones(c, STANDARD_MILESTONES(-380, 4, 70));
        await cashFlow(c, -12, 12, 1950000);
        await prisma.task.createMany({ data: [
          { ...P, title: "Finalise tender documentation", status: "DONE", dueDate: day(now, -60) },
          { ...P, title: "Evaluate tender submissions", status: "IN_PROGRESS", dueDate: day(now, 6) },
          { ...P, title: "Prepare tender recommendation report", status: "TODO", dueDate: day(now, 14) },
          { ...P, title: "Award contract", status: "TODO", dueDate: day(now, 35) },
        ] });
        const tp1 = await prisma.tenderPackage.create({ data: { ...P, packageNumber: "TP-01", title: "Trunk main construction (DN450, 3.2 km)", method: "OPEN", status: "EVALUATION", dateIssued: day(now, -45), closingDate: day(now, -10), submissionsReceived: 3, estimatedValue: 1600000, validityDays: 90, targetAwardDate: day(now, 35), criteria: DEMO_CRITERIA, panel: demoPanel(pm.name, u.thompson.name), recommendationReason: "Best value overall: the clearest plan for night works on Main Road and the shortest shutdowns.", managedById: pm.id, managedByName: pm.name } });
        await prisma.tenderSubmission.createMany({ data: [
          { tenderPackageId: tp1.id, tendererName: "Murray Civil Pty Ltd", dateReceived: day(now, -10), tenderPrice: 1548000, conforming: true, score: 84, rank: 1, recommended: true, scores: demoScores(8.5, 9, 8), createdById: pm.id, createdByName: pm.name },
          { tenderPackageId: tp1.id, tendererName: "Goulburn Constructions", dateReceived: day(now, -10), tenderPrice: 1489000, conforming: true, score: 80, rank: 2, scores: demoScores(7.5, 7, 7.5), createdById: pm.id, createdByName: pm.name },
          { tenderPackageId: tp1.id, tendererName: "Pipeline Services Group", dateReceived: day(now, -10), tenderPrice: 1712000, conforming: true, score: 71, rank: 3, scores: demoScores(7, 6.5, 8), createdById: pm.id, createdByName: pm.name },
        ] });
        await prisma.tenderPackage.create({ data: { ...P, packageNumber: "TP-02", title: "Geotechnical investigation", method: "DIRECT_ENGAGE", status: "AWARDED", dateIssued: day(now, -200), closingDate: day(now, -190), submissionsReceived: 1, estimatedValue: 45000, awardedTo: "Soil Testing Services", awardedValue: 42800, dateAwarded: day(now, -185), managedById: pm.id, managedByName: pm.name } });
        await prisma.checklistItem.createMany({ data: [
          ["Procurement plan approved", "COMPLETE", -80], ["Probity plan in place", "COMPLETE", -70], ["Tender documents issued", "COMPLETE", -45],
          ["Evaluation panel conflict of interest declarations", "COMPLETE", -9], ["Tender evaluation report", "IN_PROGRESS", null],
          ["Delegate approval to award", "NOT_STARTED", null], ["Debrief unsuccessful tenderers", "NOT_STARTED", null],
        ].map(([title, status, done]) => ({ ...P, phase: "PROCUREMENT" as const, title: title as string, status: status as "COMPLETE", completedDate: done === null ? null : day(now, done as number), responsible: pm.name, createdById: pm.id, createdByName: pm.name })) });
        await prisma.sectionLock.create({ data: { ...P, section: "procurement", passwordHash: await bcrypt.hash(DEMO_LOCK_PASSWORD, 10), setById: pm.id, setByName: pm.name } });
        await prisma.risk.createMany({ data: [
          { ...P, title: "Tender prices above estimate", category: "Commercial", inherentLikelihood: "POSSIBLE", inherentConsequence: "MODERATE", ownerName: pm.name, existingControls: "Pre-tender estimate reviewed by QS.", targetLevel: "Medium", status: "OPEN", lastReviewedAt: day(now, -5), reviewFrequency: "Monthly", createdById: pm.id, createdByName: pm.name },
          { ...P, title: "Traffic disruption on Main Road", category: "Stakeholder", inherentLikelihood: "LIKELY", inherentConsequence: "MODERATE", ownerName: pm.name, existingControls: "Traffic management required in specification.", targetLevel: "Low", treatmentStrategy: "Mitigate", mitigation: "Night works for the intersection crossing; VMS boards two weeks ahead.", treatmentOwner: "Successful contractor", residualLikelihood: "POSSIBLE", residualConsequence: "MINOR", status: "OPEN", lastReviewedAt: day(now, -5), reviewFrequency: "Monthly", createdById: pm.id, createdByName: pm.name },
        ] });
        await prisma.stakeholder.createMany({ data: [
          { ...P, name: "Department of Transport", organization: "DTP", role: "Road authority", interest: 3, influence: 4, currentEngagement: "Neutral", desiredEngagement: "Supportive", engagementActions: "Consent application for works in the arterial road reserve.", engagementOwner: pm.name },
          { ...P, name: "Main Road traders", organization: "Business", role: "Affected businesses", interest: 4, influence: 2, currentEngagement: "Unaware", desiredEngagement: "Neutral", engagementActions: "Door-knock before construction; access maintained.", engagementOwner: pm.name },
        ] });
        await sizing(c, { budget: "HIGH", scope: "MODERATE", quality: "MODERATE", changeImpact: "LOW", understanding: "LOW", deadlines: "MODERATE", dependencies: "LOW", teamSize: "MODERATE", stakeholders: "MODERATE", domainExperience: "LOW", safety: "MODERATE", environment: "MODERATE", reputation: "MODERATE" }, pm);
        const people = { pm, sponsor: "General Manager Infrastructure", director: u.thompson.name };
        await endorsedGateway(c, 1, -400, people);
        await endorsedGateway(c, 2, -300, people);
        await endorsedGateway(c, 3, -90, people);
        await endorsedGateway(c, 4, -2, people, { endorsed: false, recommendation: "PROCEED_WITH_CONDITIONS", conditions: "Award subject to DTP consent being granted." });
        await trackerDocs(c, [["bcc", "COMPLETE", "DOC24/77120", -410], ["pbc", "COMPLETE", "DOC25/03341", -310], ["dbc", "COMPLETE", "DOC25/41102", -95], ["procurementPlan", "COMPLETE", "DOC26/01182", -80]], pm);
        await prisma.projectNote.create({ data: { ...P, title: "Procurement section is locked", body: `For the demo, the Procurement & Tendering section is password protected. Unlock it with the password "${DEMO_LOCK_PASSWORD}".`, tags: ["demo"], color: "orange", pinned: true, createdById: pm.id, createdByName: pm.name } });
        await simpleReport(c, pm, "Green", "");
        await activity(c, [[-45, pm, "issued tender TP-01"], [-10, pm, "recorded 3 tender submissions for TP-01"], [-2, pm, "recorded the Gateway 4 recommendation: recommend progression with conditions"]]);
      },
    },
    {
      manager: "nguyen",
      project: {
        name: "Westfield Pump Station Refurbishment", description: "Refurbishment of a sewage pump station (demo data).",
        assetType: "Pump Station", status: "DESIGN", projectNumber: "BP-30402", bpRefNo: "BP-30402", projectDirector: "R. Thompson",
        projectSponsor: "General Manager Operations", location: "Westfield", consultant: "Hydro Design Partners", budget: 950000,
        latestApprovedBudget: 990000, contingency: 85000, startDate: d(-260), targetCompletionDate: d(500),
      },
      build: async (c) => {
        const { prisma, project: p, users: u, now } = c;
        const P = { projectId: p.id };
        const pm = u.nguyen;
        await milestones(c, STANDARD_MILESTONES(-230, 3, 45));
        await cashFlow(c, -8, 16, 940000);
        await prisma.contractRecord.create({ data: { ...P, partyType: "CONSULTANT", partyName: "Hydro Design Partners", discipline: "Mechanical & electrical design", contractNumber: "GVW-C-2026-012", contractForm: "GVW Consultancy Agreement", contractValue: 118000, approvedBudget: 130000, budgetApprovalRef: "DOC26/00841", startDate: day(now, -230), completionDate: day(now, 90), status: "ACTIVE", addedById: pm.id, addedByName: pm.name } });
        await prisma.tenderPackage.create({ data: { ...P, packageNumber: "WF-01", title: "Civil and mechanical works", method: "SELECTIVE", status: "PLANNED", targetAwardDate: day(now, 142), estimatedValue: 610000, criteria: DEMO_CRITERIA, managedById: pm.id, managedByName: pm.name } });
        const wf2 = await prisma.tenderPackage.create({ data: { ...P, packageNumber: "WF-02", title: "Switchboard supply", method: "SELECTIVE", status: "ISSUED", dateIssued: day(now, -12), siteBriefingDate: day(now, 2), closingDate: day(now, 9), validityDays: 60, targetAwardDate: day(now, 45), estimatedValue: 145000, criteria: DEMO_CRITERIA, managedById: pm.id, managedByName: pm.name } });
        await prisma.tenderSubmission.createMany({ data: ["Riverside Electrical", "Example Switchboards", "Plains Power"].map((tendererName) => ({ tenderPackageId: wf2.id, tendererName, stage: "INVITED" as const, createdById: pm.id, createdByName: pm.name })) });
        await prisma.tenderLogEntry.create({ data: { tenderPackageId: wf2.id, kind: "QUERY", reference: "1", subject: "Is a stainless steel enclosure acceptable?", raisedBy: "Example Switchboards", date: day(now, -3), createdById: pm.id, createdByName: pm.name } });
        await prisma.rfi.createMany({ data: [
          { ...P, rfiNumber: "RFI-004", subject: "Pump duty point", question: "Confirm the design duty: 42 L/s at 38 m?", response: "Confirmed; include a VSD for 30-42 L/s.", raisedTo: "Hydro Design Partners", status: "CLOSED", dateRaised: day(now, -60), dateAnswered: day(now, -55), raisedById: pm.id, raisedByName: pm.name },
          { ...P, rfiNumber: "RFI-005", subject: "Wet well access hatch", question: "Can the existing hatch be reused with a new safety grille?", raisedTo: "Hydro Design Partners", status: "OPEN", dateRaised: day(now, -6), dateRequired: day(now, 8), raisedById: pm.id, raisedByName: pm.name },
        ] });
        await prisma.documentRecord.createMany({ data: [
          { ...P, documentNumber: "WF-FD-01", title: "Functional design report", category: "Report", revision: "B", status: "APPROVED", issueDate: day(now, -40), uploadedById: pm.id, uploadedByName: pm.name },
          { ...P, documentNumber: "WF-DD-M01", title: "Detailed design - mechanical (50%)", category: "Drawing", revision: "A", status: "FOR_REVIEW", issueDate: day(now, -5), uploadedById: pm.id, uploadedByName: pm.name },
        ] });
        await pdfAttachment(c, "Westfield functional design report.pdf", ["Functional design report Rev B", "Duty: 42 L/s at 38 m", "Two duty/standby submersible pumps with VSDs"], pm);
        await prisma.projectNote.createMany({ data: [
          { ...P, title: "Pump sizing", body: "Duty point 42 L/s at 38 m head. Check against [[Valve options]] before tender.", tags: ["design", "pumps"], color: "blue", pinned: true, createdById: pm.id, createdByName: pm.name },
          { ...P, title: "Valve options", body: "Compare gate and butterfly valves for the rising main. Ask operations which they prefer to maintain.", tags: ["design", "valves"], color: "yellow", createdById: pm.id, createdByName: pm.name },
          { ...P, title: "Crane pad and site access", body: "Crane pad near the north gate. Keep the access track open for the operators during works.", tags: ["site", "access"], color: "green", createdById: pm.id, createdByName: pm.name },
          { ...P, title: "Community notice", body: "Letterbox drop two weeks before the shutdown. Link to [[Crane pad and site access]] for truck times.", tags: ["stakeholders"], color: "pink", createdById: pm.id, createdByName: pm.name },
        ] });
        await prisma.risk.createMany({ data: [
          { ...P, title: "Bypass pumping during changeover", category: "Environmental", inherentLikelihood: "POSSIBLE", inherentConsequence: "MAJOR", ownerName: pm.name, existingControls: "Overflow alarms; storage in the rising main.", targetLevel: "Medium", treatmentStrategy: "Mitigate", mitigation: "Temporary bypass pumps with 100% standby; changeover in dry weather.", treatmentOwner: pm.name, residualLikelihood: "UNLIKELY", residualConsequence: "MODERATE", status: "OPEN", lastReviewedAt: day(now, -20), reviewFrequency: "Monthly", createdById: pm.id, createdByName: pm.name },
          { ...P, title: "Asbestos in the existing switchboard", category: "Safety", inherentLikelihood: "POSSIBLE", inherentConsequence: "MAJOR", ownerName: pm.name, status: "OPEN", createdById: pm.id, createdByName: pm.name },
        ] });
        await prisma.qualityRequirement.create({ data: { ...P, reference: "QA-01", deliverable: "Detailed design package", requirementType: "GVW Internal Standard", acceptanceCriteria: "Design review closed out; Operations sign-off.", evidenceRequired: "Signed review checklist.", status: "IN_PROGRESS", ownerName: "Hydro Design Partners", reviewer: pm.name, createdByName: pm.name } });
        await sizing(c, { budget: "HIGH", scope: "MODERATE", quality: "MODERATE", changeImpact: "MODERATE", understanding: "LOW", deadlines: "LOW", dependencies: "LOW", teamSize: "MODERATE", stakeholders: "LOW", domainExperience: "LOW", safety: "MODERATE", environment: "MODERATE", reputation: "LOW" }, pm);
        const people = { pm, sponsor: "General Manager Operations", director: u.thompson.name };
        await endorsedGateway(c, 1, -250, people);
        await endorsedGateway(c, 2, -150, people);
        await trackerDocs(c, [["bcc", "COMPLETE", "DOC25/22014", -255], ["pbc", "COMPLETE", "DOC25/50331", -160], ["npv", "NOT_APPLICABLE", null, null], ["dbc", "IN_PROGRESS", null, null]], pm);
        await simpleReport(c, pm, "Green", "");
      },
    },
    {
      manager: "wilson",
      project: {
        name: "Southridge Reservoir Roof Replacement", description: "Replace a corroded reservoir roof structure (demo data).",
        assetType: "Reservoir", status: "DEFECTS_LIABILITY", projectNumber: "BP-29811", bpRefNo: "BP-29811", projectDirector: "R. Thompson",
        projectSponsor: "General Manager Operations", location: "Southridge", contractor: "Sample Constructions Pty Ltd", budget: 1200000,
        latestApprovedBudget: 1260000, contingency: 100000, contractValue: 1145000, startDate: d(-520), targetCompletionDate: d(-120), actualCompletionDate: d(-130), defectsLiabilityMonths: 24,
      },
      build: async (c) => {
        const { prisma, project: p, users: u, now } = c;
        const P = { projectId: p.id };
        const pm = u.wilson;
        await milestones(c, STANDARD_MILESTONES(-640, 6, 100));
        await cashFlow(c, -17, 2, 1230000);
        const contract = await prisma.contractRecord.create({ data: { ...P, partyType: "CONTRACTOR", partyName: "Sample Constructions Pty Ltd", discipline: "Structural steel and roofing", contractNumber: "GVW-C-2025-019", contractForm: "AS 2124", contractValue: 1145000, approvedBudget: 1200000, budgetApprovalRef: "DOC25/04471", retentionPercent: 5, defectsLiabilityMonths: 12, startDate: day(now, -420), completionDate: day(now, -130), status: "COMPLETE", securityType: "Retention", securityValue: 57250, addedById: pm.id, addedByName: pm.name } });
        await prisma.paymentClaim.create({ data: { ...P, contractId: contract.id, claimNumber: "PC-FINAL", periodEnding: day(now, -125), claimedAmount: 184000, certifiedAmount: 176500, status: "PAID", dateSubmitted: day(now, -120), dateCertified: day(now, -110), datePaid: day(now, -95), raisedById: pm.id, raisedByName: pm.name } });
        await prisma.defectItem.createMany({ data: [
          { ...P, title: "Roof sheet fixings rusting at ridge", location: "Roof, north side", category: "Corrosion", assignedTo: "Sample Constructions", dueDate: day(now, 20), status: "OPEN", dateRaised: day(now, -30), retentionHeld: 12000, raisedById: pm.id, raisedByName: pm.name },
          { ...P, title: "Hatch seal leaking", location: "Access hatch 2", category: "Water tightness", assignedTo: "Sample Constructions", status: "VERIFIED", dateRaised: day(now, -110), dateClosed: day(now, -80), raisedById: pm.id, raisedByName: pm.name },
          { ...P, title: "Ladder cage bolt missing", location: "External ladder", category: "Safety", assignedTo: "Sample Constructions", status: "RECTIFIED", dateRaised: day(now, -60), raisedById: pm.id, raisedByName: pm.name },
          { ...P, title: "Gutter fall disputed", location: "South gutter", category: "Drainage", assignedTo: "Sample Constructions", status: "DISPUTED", dateRaised: day(now, -45), raisedById: pm.id, raisedByName: pm.name, notes: "Contractor says the fall meets the drawing; survey booked." },
        ] });
        await prisma.insuranceWarranty.createMany({ data: [
          { ...P, type: "WARRANTY", title: "Roof sheeting warranty (25 years)", provider: "Example Steel Australia", referenceNumber: "WR-883301", startDate: day(now, -130), expiryDate: day(now, 365 * 25 - 130), createdById: pm.id, createdByName: pm.name },
          { ...P, type: "WARRANTY", title: "Coating system warranty (10 years)", provider: "Example Coatings", referenceNumber: "CW-11902", startDate: day(now, -130), expiryDate: day(now, 3520), createdById: pm.id, createdByName: pm.name },
        ] });
        await prisma.checklistItem.createMany({ data: [
          "Practical completion certificate issued", "As-constructed drawings received", "O&M manual received", "Asset data submitted to Asset Management", "Handover meeting held",
        ].map((title) => ({ ...P, phase: "HANDOVER" as const, title, status: "COMPLETE" as const, completedDate: day(now, -128), createdById: pm.id, createdByName: pm.name })) });
        await prisma.task.createMany({ data: [
          { ...P, title: "Practical completion", status: "DONE" },
          { ...P, title: "12-month defects inspection", status: "TODO", dueDate: day(now, 235) },
          { ...P, title: "Release retention", status: "TODO", dueDate: day(now, 240) },
        ] });
        await siteVisit(c, -30, "Reservoir roof", pm, { notes: "Defects inspection: rust at ridge fixings; gutter fall to be surveyed." }, [{ name: "Ridge fixings.png", lat: -36.42, lng: 145.38 }]);
        await prisma.lessonLearned.createMany({ data: [
          { ...P, assetType: "Reservoir", type: "POSITIVE", title: "Drone survey before design saved scaffold costs", category: "Design", description: "A drone condition survey replaced a scaffolded inspection.", recommendation: "Use drone surveys for roof condition assessments.", createdById: pm.id, createdByName: pm.name, ownerName: pm.name, periscopeRef: "PSC-LL-0128", pscReviewed: true },
          { ...P, assetType: "Reservoir", type: "NEGATIVE", title: "Specify stainless fixings in coastal or chlorinated atmospheres", category: "Quality", description: "Zinc-plated fixings are corroding within a year.", recommendation: "Specify 316 stainless fixings for reservoir roofs.", createdById: pm.id, createdByName: pm.name, ownerName: "D. Kaur", dueDate: day(now, -10), periscopeRef: "PSC-LL-0139" },
        ] });
        await prisma.benefit.create({ data: { ...P, reference: "B-01", originalProblem: "Corroded roof risked water quality contamination.", description: "No water quality incidents from roof ingress after replacement.", metrics: "Reservoir water quality sampling; inspection reports.", timeframe: "12 months after completion", ownerName: "Water Quality team", status: "ON_TRACK", createdByName: pm.name } });
        await sizing(c, { budget: "HIGH", scope: "LOW", quality: "MODERATE", changeImpact: "LOW", understanding: "LOW", deadlines: "MODERATE", dependencies: "LOW", teamSize: "MODERATE", stakeholders: "LOW", domainExperience: "LOW", safety: "MODERATE", environment: "LOW", reputation: "MODERATE" }, pm);
        const people = { pm, sponsor: "General Manager Operations", director: u.thompson.name };
        for (const [g, o] of [[1, -560], [2, -500], [3, -440], [4, -425], [5, -125]]) await endorsedGateway(c, g, o, people);
        await trackerDocs(c, [["bcc", "COMPLETE", "DOC24/10331", -565], ["pbc", "COMPLETE", "DOC24/22870", -505], ["dbc", "COMPLETE", "DOC24/40019", -445], ["procurementPlan", "COMPLETE", "DOC24/41120", -430], ["workpaper", "COMPLETE", "DOC25/30012", -125], ["handoverSummary", "COMPLETE", "DOC25/30220", -128], ["completionAdvice", "COMPLETE", "DOC25/30221", -128], ["handoverCertificate", "COMPLETE", "DOC25/30222", -128]], pm);
        await simpleReport(c, pm, "Green", "");
      },
    },
    {
      manager: "patel",
      project: {
        name: "Hillcrest Depot Office Refit", description: "Refit of a depot office building for crew facilities (demo data).",
        assetType: "Building", status: "PLANNING", projectNumber: "BP-30611", location: "Hillcrest", budget: 480000, startDate: d(-40), targetCompletionDate: d(420),
      },
      build: async (c) => {
        const { prisma, project: p, users: u, now } = c;
        const P = { projectId: p.id };
        const pm = u.patel;
        await sizing(c, { budget: "MODERATE", scope: "LOW", quality: "LOW", changeImpact: "LOW", understanding: "LOW", deadlines: "LOW", dependencies: "LOW", teamSize: "LOW", stakeholders: "MODERATE", domainExperience: "LOW", safety: "LOW", environment: "LOW", reputation: "LOW" }, pm);
        await endorsedGateway(c, 1, 10, { pm, sponsor: "General Manager People & Culture", director: u.thompson.name }, { endorsed: false, recommendation: "PROCEED" });
        await trackerDocs(c, [["bcc", "IN_PROGRESS", null, null]], pm);
        await prisma.stakeholder.createMany({ data: [
          { ...P, name: "Hillcrest field crews", organization: "GVW", role: "Building users", interest: 5, influence: 3, currentEngagement: "Supportive", desiredEngagement: "Leading", engagementActions: "Workshop on the layout; crew rep on the project team.", engagementOwner: pm.name },
          { ...P, name: "GVW Facilities", organization: "GVW", role: "Asset owner", interest: 4, influence: 4, currentEngagement: "Neutral", desiredEngagement: "Supportive", engagementOwner: pm.name },
        ] });
        await prisma.projectNote.create({ data: { ...P, title: "Crew wish list", body: "Drying room for wet gear, more lockers, a proper lunch room with a view of the yard.", tags: ["ideas", "users"], color: "purple", createdById: pm.id, createdByName: pm.name } });
        await prisma.risk.create({ data: { ...P, title: "Asbestos in the 1970s building", category: "Safety", inherentLikelihood: "LIKELY", inherentConsequence: "MAJOR", ownerName: pm.name, status: "OPEN", createdById: pm.id, createdByName: pm.name } });
        await prisma.task.createMany({ data: [
          { ...P, title: "Hazardous materials survey", status: "TODO", dueDate: day(now, 21) },
          { ...P, title: "Draft Business Case Concept", status: "IN_PROGRESS", dueDate: day(now, 10) },
        ] });
      },
    },
    {
      manager: "obrien",
      project: {
        name: "Kingsford WTP Filter Renewal", description: "Renewal of the four gravity filters at Kingsford Water Treatment Plant (demo data).",
        assetType: "Treatment Plant", status: "COMPLETE", projectNumber: "BP-29102", bpRefNo: "BP-29102", projectDirector: "R. Thompson",
        projectSponsor: "General Manager Operations", location: "Kingsford", contractor: "Filter Works Australia", budget: 3200000,
        latestApprovedBudget: 3200000, contingency: 250000, contractValue: 2880000, startDate: d(-900), targetCompletionDate: d(-240), actualCompletionDate: d(-252),
      },
      build: async (c) => {
        const { prisma, project: p, users: u, now } = c;
        const P = { projectId: p.id };
        const pm = u.obrien;
        await milestones(c, STANDARD_MILESTONES(-880, 6, 100));
        await cashFlow(c, -26, -8, 3050000);
        await prisma.contractRecord.create({ data: { ...P, partyType: "CONTRACTOR", partyName: "Filter Works Australia", contractNumber: "GVW-C-2024-033", contractForm: "AS 4000", contractValue: 2880000, approvedBudget: 3050000, budgetApprovalRef: "DOC24/18810", status: "COMPLETE", startDate: day(now, -600), completionDate: day(now, -252), addedById: pm.id, addedByName: pm.name } });
        await prisma.benefit.createMany({ data: [
          { ...P, reference: "B-01", originalProblem: "Filter media at end of life; turbidity spikes after backwash.", description: "Filtered water turbidity below 0.2 NTU 95% of the time.", metrics: "Online turbidity, monthly report.", timeframe: "12 months", ownerName: "Water Quality team", status: "REALISED", comments: "Achieved 99.1% over 12 months.", createdByName: pm.name },
          { ...P, reference: "B-02", description: "Backwash water use down 15%.", metrics: "Backwash volume per ML treated.", timeframe: "12 months", ownerName: "T. Morgan", status: "NOT_REALISED", comments: "11% reduction; backwash sequence being retuned.", createdByName: pm.name },
        ] });
        await prisma.lessonLearned.create({ data: { ...P, assetType: "Treatment Plant", type: "POSITIVE", title: "Staged filter outages kept the plant in supply", category: "Planning", description: "One filter at a time, with Operations' winter demand forecast.", recommendation: "Stage treatment plant renewals around seasonal demand.", createdById: pm.id, createdByName: pm.name, ownerName: pm.name, periscopeRef: "PSC-LL-0101", pscReviewed: true } });
        await sizing(c, { budget: "HIGH", scope: "MODERATE", quality: "HIGH", changeImpact: "MODERATE", understanding: "LOW", deadlines: "HIGH", dependencies: "MODERATE", teamSize: "HIGH", stakeholders: "MODERATE", domainExperience: "LOW", safety: "MODERATE", environment: "LOW", reputation: "MODERATE" }, pm);
        const people = { pm, sponsor: "General Manager Operations", director: u.thompson.name };
        for (const [g, o] of [[1, -880], [2, -800], [3, -700], [4, -610], [5, -245]]) await endorsedGateway(c, g, o, people);
        await trackerDocs(c, ["bcc", "pbc", "npv", "dbc", "procurementPlan", "workpaper", "handoverSummary", "completionAdvice", "handoverCertificate", "wip"].map((k, i) => [k, "COMPLETE", `DOC24/${String(60000 + i * 311)}`, -240 - i] as [string, string, string, number]), pm);
        await prisma.task.create({ data: { ...P, title: "Asset capitalisation report submitted", status: "DONE" } });
      },
    },
    {
      manager: "wilson",
      project: {
        name: "Lakeside SPS Odour Control", description: "Odour control unit for the Lakeside sewage pump station (demo data).",
        assetType: "Pump Station", status: "PROJECT_COMPLETION", projectNumber: "BP-30120", bpRefNo: "BP-30120", projectDirector: "R. Thompson",
        projectSponsor: "General Manager Operations", location: "Lakeside", contractor: "Clean Air Water Pty Ltd", budget: 620000,
        latestApprovedBudget: 655000, contingency: 50000, contractValue: 548000, startDate: d(-380), targetCompletionDate: d(-10),
      },
      build: async (c) => {
        const { prisma, project: p, users: u, now } = c;
        const P = { projectId: p.id };
        const pm = u.wilson;
        await milestones(c, STANDARD_MILESTONES(-460, 5, 95));
        await cashFlow(c, -12, 2, 640000);
        await prisma.checklistItem.createMany({ data: [
          ["COMMISSIONING", "Carbon filter media loaded", "COMPLETE"], ["COMMISSIONING", "Fan performance test", "COMPLETE"], ["COMMISSIONING", "H2S removal efficiency test (>99%)", "IN_PROGRESS"],
          ["HANDOVER", "O&M manual received", "COMPLETE"], ["HANDOVER", "Operator training", "NOT_STARTED"], ["HANDOVER", "Spare carbon media delivered", "NOT_APPLICABLE"],
        ].map(([phase, title, status]) => ({ ...P, phase: phase as "COMMISSIONING", title, status: status as "COMPLETE", completedDate: status === "COMPLETE" ? day(now, -12) : null, responsible: "Clean Air Water", createdById: pm.id, createdByName: pm.name })) });
        await prisma.communityEnquiry.createMany({ data: [
          { ...P, reference: "CE-007", category: "OTHER", source: "Phone", description: "Odour noticed at the lake walking track in the evening.", dateReceived: day(now, -16), status: "RESOLVED", resolution: "Fan was off during commissioning; restarted. No further complaints.", dateResolved: day(now, -15), loggedById: pm.id, loggedByName: pm.name },
          { ...P, reference: "CE-008", category: "NOISE", source: "Email", description: "Fan hum at night.", dateReceived: day(now, -4), status: "OPEN", assignedTo: pm.name, loggedById: pm.id, loggedByName: pm.name },
        ] });
        await prisma.environmentalMonitoringRecord.createMany({ data: [-28, -21, -14, -7, -1].map((o, i) => ({ ...P, parameter: "H2S at boundary", location: "Walking track fence", monitoringDate: day(now, o), readingValue: [4.2, 3.1, 0.8, 0.4, 0.3][i], unit: "ppm", limitValue: 1, limitType: "MAX" as const, correctiveAction: i < 2 ? "Unit not yet in service; temporary dosing increased." : null, monitoredById: pm.id, monitoredByName: pm.name })) });
        await prisma.defectItem.create({ data: { ...P, title: "Duct support bracket loose", location: "Odour unit inlet duct", assignedTo: "Clean Air Water", dueDate: day(now, 7), status: "OPEN", dateRaised: day(now, -5), raisedById: pm.id, raisedByName: pm.name } });
        await siteVisit(c, -12, "Odour control unit", pm, { notes: "Commissioning underway; fan running; carbon loaded." }, [{ name: "Odour unit.png", lat: -36.31, lng: 145.52 }]);
        await sizing(c, { budget: "HIGH", scope: "LOW", quality: "MODERATE", changeImpact: "LOW", understanding: "LOW", deadlines: "LOW", dependencies: "LOW", teamSize: "MODERATE", stakeholders: "MODERATE", domainExperience: "MODERATE", safety: "MODERATE", environment: "MODERATE", reputation: "MODERATE" }, pm);
        const people = { pm, sponsor: "General Manager Operations", director: u.thompson.name };
        for (const [g, o] of [[1, -440], [2, -400], [3, -330], [4, -300]]) await endorsedGateway(c, g, o, people);
        await trackerDocs(c, [["bcc", "COMPLETE", "DOC25/01882", -445], ["pbc", "COMPLETE", "DOC25/07812", -405], ["dbc", "COMPLETE", "DOC25/19330", -335], ["procurementPlan", "COMPLETE", "DOC25/20101", -305], ["workpaper", "IN_PROGRESS", null, null], ["handoverSummary", "NOT_STARTED", null, null]], pm);
        await simpleReport(c, pm, "Yellow", "Approved budget increased by $35k for the acoustic enclosure; forecast now $648k.");
      },
    },
    {
      manager: "obrien",
      project: {
        name: "Riverbend Bore Field Expansion", description: "Two new production bores and a collector main at Riverbend (demo data).",
        assetType: "Water Supply", status: "ON_HOLD", projectNumber: "BP-30277", bpRefNo: "BP-30277", projectDirector: "R. Thompson",
        projectSponsor: "General Manager Infrastructure", location: "Riverbend", budget: 1750000, startDate: d(-300), targetCompletionDate: d(380),
      },
      build: async (c) => {
        const { prisma, project: p, users: u, now } = c;
        const P = { projectId: p.id };
        const pm = u.obrien;
        await milestones(c, STANDARD_MILESTONES(-280, 2, 60));
        await prisma.landIssue.createMany({ data: [
          { ...P, landowner: "Riverbend Grazing Co.", propertyAddress: "1450 Bore Rd, Riverbend", description: "Easement for the collector main across two paddocks; compensation not agreed.", status: "OPEN", dateIdentified: day(now, -120), targetResolutionDate: day(now, -15), comments: "Valuer's report received; owner wants a higher rate.", createdByName: pm.name },
          { ...P, landowner: "Murray Valley Water Entitlements", description: "Groundwater licence transfer for the new bores.", status: "IN_PROGRESS", dateIdentified: day(now, -90), targetResolutionDate: day(now, 60), createdByName: pm.name },
        ] });
        await prisma.permit.createMany({ data: [
          { ...P, title: "Bore construction licence", category: "Water", issuingAuthority: "Goulburn-Murray Water", status: "PENDING", dateApplied: day(now, -100), createdById: pm.id, createdByName: pm.name },
          { ...P, title: "Native vegetation removal permit", category: "Environmental", issuingAuthority: "Riverbend Shire", status: "REJECTED", dateApplied: day(now, -150), notes: "Re-route around remnant red gums and reapply.", createdById: pm.id, createdByName: pm.name },
        ] });
        await prisma.delay.create({ data: { ...P, title: "Waiting on groundwater entitlement", category: "Approvals", responsibleParty: "Third party", criticalPath: true, dateStarted: day(now, -60), daysImpact: 60, status: "ONGOING", raisedById: pm.id, raisedByName: pm.name } });
        await prisma.actionItem.create({ data: { ...P, type: "DECISION", title: "Project placed on hold until the entitlement transfer is approved", description: "PSC decision; design work paused, consultant on standby.", dateRaised: day(now, -55), status: "DONE", raisedById: pm.id, raisedByName: pm.name } });
        await prisma.risk.create({ data: { ...P, title: "Entitlement transfer refused", category: "Commercial", inherentLikelihood: "POSSIBLE", inherentConsequence: "SEVERE", ownerName: pm.name, existingControls: "Pre-application meeting held with the authority.", targetLevel: "High", status: "OPEN", lastReviewedAt: day(now, -50), reviewFrequency: "Quarterly", createdById: pm.id, createdByName: pm.name } });
        await sizing(c, { budget: "HIGH", scope: "MODERATE", quality: "MODERATE", changeImpact: "MODERATE", understanding: "MODERATE", deadlines: "LOW", dependencies: "HIGH", teamSize: "MODERATE", stakeholders: "HIGH", domainExperience: "MODERATE", safety: "LOW", environment: "HIGH", reputation: "MODERATE" }, pm);
        await endorsedGateway(c, 1, -290, { pm, sponsor: "General Manager Infrastructure", director: u.thompson.name });
        await trackerDocs(c, [["bcc", "COMPLETE", "DOC25/33120", -295], ["pbc", "IN_PROGRESS", null, null]], pm);
      },
    },
    {
      manager: "patel",
      project: {
        name: "Oakvale Recycled Water Scheme", description: "Recycled water supply to Oakvale sporting reserves (demo data).",
        assetType: "Recycled Water", status: "CANCELLED", projectNumber: "BP-29960", location: "Oakvale", budget: 2600000, startDate: d(-500),
      },
      build: async (c) => {
        const { prisma, project: p, users: u } = c;
        const P = { projectId: p.id };
        const pm = u.patel;
        await prisma.actionItem.create({ data: { ...P, type: "DECISION", title: "Project cancelled: Council withdrew its funding contribution", description: "PSC decision. Business case no longer stacks up without Council's 40% share.", dateRaised: day(c.now, -200), status: "DONE", raisedById: pm.id, raisedByName: pm.name } });
        await prisma.lessonLearned.create({ data: { ...P, assetType: "Recycled Water", type: "NEGATIVE", title: "Lock in co-funding before detailed design", category: "Governance", description: "Design spend of $180k was written off when the partner withdrew.", recommendation: "Require a signed funding agreement before Gateway 2.", createdById: pm.id, createdByName: pm.name, ownerName: "R. Thompson", periscopeRef: "PSC-LL-0115", pscReviewed: true } });
        await activity(c, [[-200, pm, "changed the status from Planning to Cancelled"]]);
      },
    },
  ];
}

// Things that aren't one project's: tool suggestions, TRIM links, a task
// template and general lessons.
export async function DEMO_GLOBALS({ prisma, users: u }: { prisma: PrismaClient; users: DemoUsers; now: Date }) {
  await prisma.toolSuggestion.createMany({ data: [
    { title: "Show contractor insurance expiry on the dashboard", category: "NEW_FEATURE", status: "DONE", response: "Added to the Alerts tab.", createdById: u.nguyen.id, createdByName: u.nguyen.name, isDemo: true },
    { title: "Export the risk register to Excel in the workbook layout", category: "IMPROVEMENT", status: "PLANNED", createdById: u.wilson.id, createdByName: u.wilson.name, isDemo: true },
    { title: "Let contractors answer RFIs directly", category: "NEW_FEATURE", status: "IN_PROGRESS", response: "Starting with share links for RFIs and defects.", createdById: u.patel.id, createdByName: u.patel.name, isDemo: true },
    { title: "Dark mode is too dark on the charts", category: "BUG", status: "OPEN", createdById: u.obrien.id, createdByName: u.obrien.name, isDemo: true },
    { title: "Weekly email of overdue actions", category: "IMPROVEMENT", status: "DECLINED", response: "The daily digest already covers this; turn it on in your account menu.", createdById: u.thompson.id, createdByName: u.thompson.name, isDemo: true },
  ] });
  await prisma.trimLink.createMany({ data: [
    { kind: "TRIM", title: "APD project management framework", location: "DOC23/68562", category: "Procedures", description: "Capital gateway process diagram and guidance.", createdById: u.admin.id, createdByName: u.admin.name, isDemo: true },
    { kind: "TRIM", title: "Instrument of Delegation", location: "QDOC/1158", category: "Governance", createdById: u.admin.id, createdByName: u.admin.name, isDemo: true },
    { kind: "GENERAL", title: "GVW standard drawings", location: "https://intranet.example.com/standard-drawings", category: "Design", createdById: u.admin.id, createdByName: u.admin.name, isDemo: true },
    { kind: "GENERAL", title: "Procurement policy", location: "https://intranet.example.com/procurement", category: "Procurement", createdById: u.admin.id, createdByName: u.admin.name, isDemo: true },
  ] });
  await prisma.taskTemplate.create({ data: {
    name: "Pump station renewal", description: "Standard steps for a sewage pump station renewal.", assetType: "Pump Station", isDemo: true,
    milestones: ["Concept Design", "Detailed Design", "Construction Tender Award", "Construction", "Commissioning"],
    createdById: u.admin.id,
    items: { create: [
      { title: "Condition assessment", dueOffsetDays: 14, sortOrder: 0 },
      { title: "Bypass pumping plan", dueOffsetDays: 60, sortOrder: 1 },
      { title: "Operations workshop on the control philosophy", dueOffsetDays: 75, sortOrder: 2 },
      { title: "Commissioning plan", dueOffsetDays: 300, sortOrder: 3 },
    ] },
  } });
  await prisma.lessonLearned.createMany({ data: [
    { assetType: "Pipeline", type: "POSITIVE", title: "Pothole services early on urban pipeline jobs", category: "Design", description: "Potholing during design avoided clashes on three projects.", recommendation: "Budget potholing in the design phase for urban mains.", createdById: u.thompson.id, createdByName: u.thompson.name, ownerName: u.thompson.name, isDemo: true },
    { type: "NEGATIVE", title: "Monthly reports drift from the cash flow", category: "Reporting", description: "Reports were filled in by hand and didn't match the dashboard.", recommendation: "Use the dashboard's monthly report autofill.", createdById: u.admin.id, createdByName: u.admin.name, isDemo: true },
  ] });
}
