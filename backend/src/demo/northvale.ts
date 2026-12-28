import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { DemoContext, activity, at, cashFlow, day, endorsedGateway, milestones, monthlyReports, pdfAttachment, siteVisit, sizing, trackerDocs, DEMO_CRITERIA, demoPanel, demoScores } from "./builders";
import { demoPhotoPng, writeDemoFile } from "./files";

// The flagship demo project: in construction, with something in every
// register so every tab and widget has a story to tell.
export const NORTHVALE = {
  name: "Northvale WRP Upgrade",
  description: "Capacity upgrade of the Northvale Water Reclamation Plant (demo data).",
};

export async function buildNorthvale(c: DemoContext) {
  const { prisma, project: p, users: u, now } = c;
  const P = { projectId: p.id };
  const pm = u.nguyen;

  // --- Schedule
  await milestones(c, [
    ["Design Consultancy Award", -560, -560, -560, 100],
    ["Concept Design", -470, -455, -455, 100, "Two weeks later than planned while the process options were agreed with Operations."],
    ["Functional Design", -380, -380, -385, 100],
    ["Detailed Design", -290, -270, -268, 100, "Moved to allow geotechnical investigation of the clarifier footprint (DOC25/40122)."],
    ["Construction Tender Award", -230, -230, -226, 100],
    ["Construction", 150, 182, null, 64, "EOT-02 approved for 21 days (wet weather). Forecast includes 11 days of the claimed latent-condition delay."],
  ]);
  await prisma.task.createMany({
    data: [
      { ...P, title: "Complete civil works - clarifier upgrade", status: "DONE", dueDate: day(now, -120) },
      { ...P, title: "Mechanical installation - blowers", status: "IN_PROGRESS", dueDate: day(now, 18) },
      { ...P, title: "Electrical & controls commissioning", status: "TODO", dueDate: day(now, 120) },
      { ...P, title: "Practical completion inspection", status: "TODO", dueDate: day(now, 182) },
      { ...P, title: "Review contractor's monthly programme update", status: "TODO", dueDate: day(now, 5), recurrence: "MONTHLY" },
      { ...P, title: "Weekly site meeting minutes to TRIM", status: "TODO", dueDate: day(now, 2), recurrence: "WEEKLY" },
      { ...P, title: "Confirm SCADA tag list with Operations", status: "TODO", dueDate: day(now, -4) },
      { ...P, title: "Issue revised traffic management plan to Council", status: "IN_PROGRESS", dueDate: day(now, 1) },
    ],
  });
  // A task with photos attached (5.4.0).
  const photoTask = await prisma.task.create({
    data: { ...P, title: "Check blower plinth set-out against drawings", description: "Photos from the site walk show the plinth hold-down bolts.", status: "IN_PROGRESS", dueDate: day(now, 6) },
  });
  for (const [i, name] of ["Blower plinth - north.png", "Hold-down bolts.png"].entries()) {
    const file = writeDemoFile(p.id, ".png", demoPhotoPng(40 + i));
    await prisma.attachment.create({
      data: { ...P, ...file, originalName: name, mimeType: "image/png", taskId: photoTask.id, uploadedById: pm.id, uploadedByName: pm.name },
    });
  }

  // --- Contracts, variations, claims
  const consultant = await prisma.contractRecord.create({
    data: {
      ...P, partyType: "CONSULTANT", partyName: "Riverside Engineering Consultants", discipline: "Process & civil design",
      contractNumber: "GVW-C-2025-041", contractForm: "GVW Consultancy Agreement", contractValue: 640000, approvedBudget: 700000,
      budgetApprovalRef: "DOC25/18874", contingency: 60000, poNumber: "PO-118203", startDate: day(now, -570), completionDate: day(now, 200),
      status: "ACTIVE", addedById: pm.id, addedByName: pm.name, approvalDocRef: "DOC25/18874",
    },
  });
  const builder = await prisma.contractRecord.create({
    data: {
      ...P, partyType: "CONTRACTOR", partyName: "Example Civil Pty Ltd", discipline: "Design & construct - civil, mechanical, electrical",
      contractNumber: "GVW-C-2025-077", contractForm: "AS 4000", contractValue: 7120000, approvedBudget: 7700000, budgetApprovalRef: "DOC25/52210",
      contingency: 450000, provisionalItemsValue: 130000, retentionPercent: 5, defectsLiabilityMonths: 12, poNumber: "PO-120554",
      executionDate: day(now, -224), startDate: day(now, -210), completionDate: day(now, 168), status: "ACTIVE",
      securityType: "Bank guarantee", securityValue: 356000, approvalDocRef: "DOC25/52210",
      notes: "Separable portion 2 (sludge thickener) excluded from this contract.", addedById: pm.id, addedByName: pm.name,
    },
  });
  const v1 = await prisma.variation.create({ data: { ...P, contractId: builder.id, reference: "VAR-001", title: "Additional dewatering at clarifier excavation", category: "Latent condition", costImpact: 86500, timeImpactDays: 6, status: "APPROVED", dateRaised: day(now, -150), dateDecided: day(now, -138), raisedById: pm.id, raisedByName: pm.name, fundedFrom: "C1 Contract contingency", approvalReference: "DOC26/03317", ...at(now, -150) } });
  await prisma.variation.create({ data: { ...P, contractId: builder.id, reference: "VAR-002", title: "Upgrade blower acoustic enclosures", category: "Scope change", costImpact: 42300, timeImpactDays: 0, status: "APPROVED", dateRaised: day(now, -95), dateDecided: day(now, -80), raisedById: pm.id, raisedByName: pm.name, fundedFrom: "B2 Acoustic treatment (provisional)", approvalReference: "DOC26/07781", ...at(now, -95) } });
  const v3 = await prisma.variation.create({ data: { ...P, contractId: builder.id, reference: "VAR-003", title: "Relocate RAS pump control panel", description: "Operations asked for the panel to move out of the wet well enclosure for safer access.", category: "Client request", costImpact: 28750, timeImpactDays: 3, status: "PROPOSED", dateRaised: day(now, -9), raisedById: pm.id, raisedByName: pm.name, fundedFrom: "C1 Contract contingency", ...at(now, -9) } });
  await prisma.variation.create({ data: { ...P, contractId: builder.id, reference: "VAR-004", title: "Delete redundant scum trough coating", category: "Scope reduction", costImpact: -14200, status: "APPROVED", dateRaised: day(now, -60), dateDecided: day(now, -52), raisedById: pm.id, raisedByName: pm.name, fundedFrom: "A1 Lump sum", approvalReference: "DOC26/09102", ...at(now, -60) } });
  await prisma.variation.create({ data: { ...P, contractId: consultant.id, reference: "VAR-C01", title: "Additional geotechnical boreholes", category: "Design", costImpact: 18400, status: "REJECTED", dateRaised: day(now, -300), dateDecided: day(now, -290), raisedById: pm.id, raisedByName: pm.name, notes: "Covered by the consultant's existing scope.", ...at(now, -300) } });

  const claims = [
    ["PC-07", -95, 612000, 598400, "PAID"], ["PC-08", -65, 704500, 690100, "PAID"], ["PC-09", -35, 655200, 641800, "PAID"],
    ["PC-10", -5, 721900, null, "SUBMITTED"],
  ] as const;
  const claimIds: string[] = [];
  for (const [no, off, claimed, cert, status] of claims) {
    const cl = await prisma.paymentClaim.create({
      data: {
        ...P, contractId: builder.id, claimNumber: no, periodEnding: day(now, off - 3), claimedAmount: claimed, certifiedAmount: cert,
        status, dateSubmitted: day(now, off), dateCertified: cert ? day(now, off + 9) : null, datePaid: status === "PAID" ? day(now, off + 27) : null,
        raisedById: pm.id, raisedByName: pm.name, trimLink: `DOC26/${String(20000 + claimIds.length * 1311)}`,
      },
    });
    claimIds.push(cl.id);
  }

  // Approvals waiting on people (the bell and the Approvals page).
  await prisma.approvalRequest.create({ data: { ...P, entityType: "variation", entityId: v3.id, entityLabel: "VAR-003 Relocate RAS pump control panel", amount: 28750, requestedById: pm.id, requestedByName: pm.name, approverId: u.admin.id, approverName: u.admin.name, note: "Operations' request; funded from contingency. Within my delegation once you've agreed scope.", ...at(now, -8) } });
  await prisma.approvalRequest.create({ data: { ...P, entityType: "paymentClaim", entityId: claimIds[3], entityLabel: "Payment claim PC-10", amount: 721900, requestedById: pm.id, requestedByName: pm.name, approverId: u.thompson.id, approverName: u.thompson.name, note: "Superintendent's assessment attached in TRIM.", ...at(now, -3) } });
  await prisma.approvalRequest.create({ data: { ...P, entityType: "variation", entityId: v1.id, entityLabel: "VAR-001 Additional dewatering", amount: 86500, requestedById: pm.id, requestedByName: pm.name, approverId: u.thompson.id, approverName: u.thompson.name, status: "APPROVED", decisionComment: "Approved. Latent condition confirmed by the geotech.", decidedAt: day(now, -138), ...at(now, -146) } });

  // --- Cash flow (FY spread), budget history and amendments
  await cashFlow(c, -15, 7, 8100000);
  await prisma.fieldChange.createMany({
    data: [
      { ...P, entityType: "project", entityId: p.id, entityLabel: p.name, field: "latestApprovedBudget", oldValue: "8500000", newValue: "8900000", userId: pm.id, userName: pm.name, createdAt: day(now, -140) },
      { ...P, entityType: "project", entityId: p.id, entityLabel: p.name, field: "targetCompletionDate", oldValue: day(now, 150).toISOString().slice(0, 10), newValue: day(now, 171).toISOString().slice(0, 10), userId: pm.id, userName: pm.name, createdAt: day(now, -70) },
      { ...P, entityType: "contract", entityId: builder.id, entityLabel: "Example Civil Pty Ltd", field: "contractValue", oldValue: "6990000", newValue: "7120000", userId: pm.id, userName: pm.name, createdAt: day(now, -200) },
    ],
  });
  await prisma.projectAmendment.createMany({
    data: [
      { ...P, category: "BUDGET", title: "Project Amendment Advice #1 - budget increase", previousValue: "$8,500,000", newValue: "$8,900,000", reason: "Latent ground conditions at the clarifier and higher electrical tender prices.", approvalRef: "DOC26/02215", effectiveDate: day(now, -140), createdById: pm.id, createdByName: pm.name },
      { ...P, category: "SCHEDULE", title: "Completion target moved for EOT-02", previousValue: day(now, 150).toISOString().slice(0, 10), newValue: day(now, 171).toISOString().slice(0, 10), reason: "21 days of wet weather granted under the contract.", approvalRef: "DOC26/10870", effectiveDate: day(now, -70), createdById: pm.id, createdByName: pm.name },
      { ...P, category: "SCOPE", title: "Sludge thickener moved to a separate project", reason: "Funding re-phased to next financial year by the PSC.", approvalRef: "DOC25/61002", effectiveDate: day(now, -250), createdById: pm.id, createdByName: pm.name },
    ],
  });

  // --- Time: EOTs and delays
  await prisma.eotClaim.createMany({
    data: [
      { ...P, reference: "EOT-01", title: "Late access to the inlet works", cause: "GVW", daysClaimed: 10, daysGranted: 7, status: "APPROVED", dateSubmitted: day(now, -170), dateDecided: day(now, -158), raisedById: pm.id, raisedByName: pm.name },
      { ...P, reference: "EOT-02", title: "Wet weather - July/August", cause: "Weather", daysClaimed: 24, daysGranted: 21, status: "APPROVED", dateSubmitted: day(now, -82), dateDecided: day(now, -70), raisedById: pm.id, raisedByName: pm.name },
      { ...P, reference: "EOT-03", title: "Rock in blower building footings", cause: "Latent condition", daysClaimed: 15, status: "SUBMITTED", dateSubmitted: day(now, -6), raisedById: pm.id, raisedByName: pm.name, notes: "Superintendent's assessment due within 28 days." },
    ],
  });
  await prisma.delay.createMany({
    data: [
      { ...P, title: "Blower delivery from overseas supplier", category: "Supply", responsibleParty: "Contractor", criticalPath: true, dateStarted: day(now, -24), daysImpact: 11, status: "ONGOING", mitigation: "Contractor re-sequencing to install pipework first; weekly supplier updates.", raisedById: pm.id, raisedByName: pm.name },
      { ...P, title: "Wet weather", category: "Weather", responsibleParty: "Neutral", criticalPath: true, dateStarted: day(now, -110), dateEnded: day(now, -84), daysImpact: 21, status: "RESOLVED", eotReference: "EOT-02", raisedById: pm.id, raisedByName: pm.name },
      { ...P, title: "Rock encountered at blower building", category: "Latent condition", responsibleParty: "GVW", criticalPath: false, dateStarted: day(now, -12), daysImpact: 4, status: "ONGOING", eotReference: "EOT-03", raisedById: pm.id, raisedByName: pm.name },
    ],
  });

  // --- Risks and opportunities (workbook fields included)
  const risk = (r: Omit<Prisma.RiskUncheckedCreateInput, "projectId" | "createdByName">): Prisma.RiskUncheckedCreateInput => ({ ...P, createdById: pm.id, createdByName: pm.name, reviewFrequency: "Monthly", reportingRequired: "Project Sponsor", ...r });
  const risks = await Promise.all([
    prisma.risk.create({ data: risk({ title: "Blower delivery delay pushes commissioning past summer peak", category: "Procurement", impact: "Plant capacity shortfall over summer; potential EPA licence exceedance.", existingControls: "Weekly supplier tracking; temporary aeration hire quote held.", inherentLikelihood: "LIKELY", inherentConsequence: "MAJOR", targetLevel: "Medium", treatmentStrategy: "Mitigate", mitigation: "Pre-book temporary blowers; re-sequence works so pipework is ready on delivery.", treatmentOwner: "Example Civil (Site Manager)", residualLikelihood: "POSSIBLE", residualConsequence: "MODERATE", ownerName: pm.name, status: "MITIGATING", movement: "Increased", lastReviewedAt: day(now, -6), dueDate: day(now, 30), reportingRequired: "Project Sponsor and Portfolio Steering Committee" }) }),
    prisma.risk.create({ data: risk({ title: "Contaminated soil in the new aeration tank footprint", category: "Environmental", impact: "Disposal cost and delay.", existingControls: "Preliminary site investigation; provisional sum in contract.", inherentLikelihood: "POSSIBLE", inherentConsequence: "MAJOR", targetLevel: "Medium", treatmentStrategy: "Mitigate", mitigation: "Targeted contamination assessment before excavation; spoil stockpile management plan.", treatmentOwner: pm.name, residualLikelihood: "UNLIKELY", residualConsequence: "MODERATE", ownerName: pm.name, status: "OPEN", movement: "Decreased", lastReviewedAt: day(now, -12) }) }),
    prisma.risk.create({ data: risk({ title: "Live plant interface during tie-ins", category: "Safety", impact: "Exposure of workers to live process and confined spaces.", existingControls: "Permit to work system; Operations isolation procedure.", inherentLikelihood: "POSSIBLE", inherentConsequence: "SEVERE", targetLevel: "Medium", treatmentStrategy: "Mitigate", mitigation: "Joint isolation planning; tie-ins at low flow overnight with Operations on site.", treatmentOwner: "T. Morgan (Operations)", residualLikelihood: "RARE", residualConsequence: "MAJOR", ownerName: pm.name, status: "MITIGATING", movement: "No Movement", lastReviewedAt: day(now, -20) }) }),
    prisma.risk.create({ data: risk({ title: "Odour complaints from residents during tank works", category: "Reputation", impact: "Community complaints and media interest.", existingControls: "Community notification letters.", inherentLikelihood: "POSSIBLE", inherentConsequence: "MODERATE", targetLevel: "Low", treatmentStrategy: "Mitigate", mitigation: "Odour suppression; works notices; enquiry hotline.", treatmentOwner: "S. Patel", residualLikelihood: "UNLIKELY", residualConsequence: "MINOR", ownerName: u.patel.name, status: "OPEN", movement: "New", lastReviewedAt: day(now, -45) }) }),
    prisma.risk.create({ data: risk({ title: "SCADA integration resourcing", category: "Resource", impact: "Commissioning delay if the integrator is unavailable.", existingControls: "Integrator booked under the panel contract.", inherentLikelihood: "UNLIKELY", inherentConsequence: "MODERATE", targetLevel: "Low", treatmentStrategy: "Share", mitigation: "Integrator to provide a named backup engineer.", treatmentOwner: "D. Kaur", residualLikelihood: "UNLIKELY", residualConsequence: "MINOR", ownerName: pm.name, status: "OPEN", lastReviewedAt: day(now, -15) }) }),
    prisma.risk.create({ data: risk({ type: "OPPORTUNITY", title: "Reuse excavated rock as access track base", category: "Commercial", impact: "Saves import and disposal costs.", inherentLikelihood: "LIKELY", inherentConsequence: "MINOR", treatmentStrategy: "Exploit", mitigation: "Geotech to confirm suitability; agree rate with the contractor.", ownerName: pm.name, status: "OPEN", lastReviewedAt: day(now, -10) }) }),
    prisma.risk.create({ data: risk({ title: "Concrete supply during the Christmas shutdown", category: "Procurement", inherentLikelihood: "POSSIBLE", inherentConsequence: "MINOR", targetLevel: "Low", existingControls: "Pours scheduled before 20 December.", ownerName: pm.name, status: "CLOSED", lastReviewedAt: day(now, -30) }) }),
  ]);

  // --- People
  await prisma.stakeholder.createMany({
    data: [
      { ...P, name: "T. Morgan", organization: "GVW Operations", role: "Treatment Operations Manager", email: "t.morgan@example.com", interest: 5, influence: 5, currentEngagement: "Supportive", desiredEngagement: "Leading", engagementActions: "Fortnightly operations interface meeting; sign-off on tie-in plans.", engagementOwner: pm.name },
      { ...P, name: "Northvale Shire Council", organization: "Council", role: "Planning & traffic", email: "planning@example.com", interest: 3, influence: 4, currentEngagement: "Neutral", desiredEngagement: "Supportive", engagementActions: "Monthly update on traffic management and haul routes.", engagementOwner: u.patel.name },
      { ...P, name: "EPA Victoria", organization: "EPA", role: "Licence regulator", interest: 3, influence: 5, currentEngagement: "Neutral", desiredEngagement: "Neutral", engagementActions: "Notify before bypass events; quarterly licence report.", engagementOwner: pm.name },
      { ...P, name: "Riverside residents' group", organization: "Community", role: "Neighbours", phone: "0400 000 000", interest: 4, influence: 2, currentEngagement: "Resistant", desiredEngagement: "Neutral", engagementActions: "Letterbox drops before noisy works; odour hotline.", engagementOwner: u.patel.name },
      { ...P, name: "Taungurung Land and Waters Council", organization: "Traditional Owners", role: "Cultural heritage", interest: 3, influence: 3, currentEngagement: "Supportive", desiredEngagement: "Supportive", engagementActions: "Site induction attendance; notify of any finds.", engagementOwner: pm.name },
    ],
  });

  // --- Meetings, actions and decisions
  const mm = await prisma.meetingMinutes.create({
    data: { ...P, title: "Site meeting #18", meetingDate: day(now, -7), meetingType: "Site meeting", location: "Site office", attendees: "A. Nguyen (GVW), T. Morgan (GVW Ops), B. Carter (Example Civil), L. Ng (Riverside)", summary: "Blower delivery slipping; re-sequence pipework. RAS panel relocation variation to be priced. Tie-in plan for aeration tank 2 agreed in principle.", nextMeetingDate: day(now, 7), recordedById: pm.id, recordedByName: pm.name },
  });
  await prisma.meetingMinutes.create({
    data: { ...P, title: "Site meeting #17", meetingDate: day(now, -21), meetingType: "Site meeting", location: "Site office", attendees: "A. Nguyen, T. Morgan, B. Carter", summary: "Wet weather recovery plan reviewed. EOT-02 granted.", recordedById: pm.id, recordedByName: pm.name },
  });
  await pdfAttachment(c, "Site meeting 18 minutes.pdf", ["Meeting: Site meeting #18", "Attendees: GVW, Example Civil, Riverside", "1. Blower delivery update", "2. RAS panel relocation - price requested", "3. Tie-in plan for aeration tank 2"], pm, { meetingMinutesId: mm.id });
  await prisma.actionItem.createMany({
    data: [
      { ...P, title: "Price the RAS panel relocation", ownerName: "B. Carter (Example Civil)", dueDate: day(now, 3), status: "IN_PROGRESS", dateRaised: day(now, -7), raisedById: pm.id, raisedByName: pm.name, meetingMinutesId: mm.id },
      { ...P, title: "Confirm temporary blower hire availability", ownerName: pm.name, dueDate: day(now, -2), status: "OPEN", dateRaised: day(now, -7), raisedById: pm.id, raisedByName: pm.name, meetingMinutesId: mm.id },
      { ...P, title: "Issue tie-in isolation plan for Operations sign-off", ownerName: "T. Morgan", dueDate: day(now, 10), status: "OPEN", dateRaised: day(now, -7), raisedById: pm.id, raisedByName: pm.name, meetingMinutesId: mm.id },
      { ...P, title: "Update community notice for night works", ownerName: u.patel.name, dueDate: day(now, -20), status: "DONE", dateRaised: day(now, -30), dateClosed: day(now, -22), raisedById: pm.id, raisedByName: pm.name },
      { ...P, type: "DECISION", title: "Proceed with temporary aeration hire if blowers slip past 1 February", description: "Agreed with Operations; cost to come from contingency.", dateRaised: day(now, -7), raisedById: pm.id, raisedByName: pm.name, meetingMinutesId: mm.id, status: "DONE" },
      { ...P, type: "DECISION", title: "Separable portion 2 (sludge thickener) deferred to a new project", dateRaised: day(now, -250), raisedById: pm.id, raisedByName: pm.name, status: "DONE" },
    ],
  });

  // --- Site
  await siteVisit(c, -3, "Aeration tank 2 and blower building", pm,
    { notes: "Formwork for blower building slab complete. Tank 2 diffuser grid 60% installed.", discussion: "Discussed rock removal method with the contractor; hammering limited to 7am-6pm.", outcomes: "Contractor to submit EOT-03 particulars. Photos to TRIM." },
    [{ name: "Blower building slab.png", lat: -36.3801, lng: 145.4012 }, { name: "Tank 2 diffusers.png", lat: -36.3805, lng: 145.4018 }, { name: "Rock at footing.png", lat: -36.3799, lng: 145.4009 }]);
  await siteVisit(c, -24, "Clarifier upgrade", pm,
    { notes: "Clarifier civil works complete; handrails being fitted.", outcomes: "Defect list started for minor concrete repairs." },
    [{ name: "Clarifier complete.png", lat: -36.3810, lng: 145.4025 }, { name: "Handrails.png", lat: -36.3811, lng: 145.4027 }]);
  await prisma.archiveLink.createMany({ data: [
    { ...P, archiveType: "ASSET", archiveId: "AS-NV-0101", label: "Northvale WRP - Clarifier 1 (asset record)", url: "https://archive.example.com/assets/AS-NV-0101", createdById: pm.id, createdByName: pm.name },
    { ...P, archiveType: "FILE", archiveId: "FL-88231", label: "1998 as-constructed drawings - aeration tanks", url: "https://archive.example.com/files/FL-88231", createdById: pm.id, createdByName: pm.name },
  ] });

  // --- Documents, RFIs, correspondence
  await pdfAttachment(c, "NV-C-201 Clarifier general arrangement.pdf", ["Drawing NV-C-201 Rev C", "Clarifier 1 - general arrangement", "Scale 1:100 @ A1"], pm);
  await pdfAttachment(c, "Construction programme rev 6.pdf", ["Programme revision 6", "Includes EOT-02 (21 days)", "Practical completion forecast updated"], pm);
  await prisma.documentRecord.createMany({ data: [
    { ...P, documentNumber: "NV-C-201", title: "Clarifier general arrangement", category: "Drawing", revision: "C", status: "APPROVED", issueDate: day(now, -230), uploadedById: pm.id, uploadedByName: pm.name },
    { ...P, documentNumber: "NV-M-310", title: "Blower building mechanical layout", category: "Drawing", revision: "B", status: "FOR_REVIEW", issueDate: day(now, -14), uploadedById: pm.id, uploadedByName: pm.name },
    { ...P, documentNumber: "NV-E-402", title: "Single line diagram", category: "Drawing", revision: "A", status: "SUPERSEDED", issueDate: day(now, -260), uploadedById: pm.id, uploadedByName: pm.name, notes: "Replaced by Rev B (switchboard change)." },
    { ...P, documentNumber: "NV-SPEC-01", title: "Technical specification - mechanical", category: "Specification", revision: "2", status: "APPROVED", issueDate: day(now, -240), uploadedById: pm.id, uploadedByName: pm.name },
    { ...P, documentNumber: "NV-ITP-05", title: "Inspection & test plan - aeration diffusers", category: "ITP", revision: "1", status: "DRAFT", uploadedById: pm.id, uploadedByName: pm.name },
  ] });
  const rfi = await prisma.rfi.create({ data: { ...P, rfiNumber: "RFI-023", subject: "Diffuser grid levels in tank 2", question: "Drawing NV-M-305 shows diffuser invert at RL 112.450 but the tank floor survey is RL 112.520. Please confirm the intended level.", response: "Set the grid 70 mm above the surveyed floor; revised detail to follow.", raisedTo: "Riverside Engineering", status: "ANSWERED", dateRaised: day(now, -12), dateRequired: day(now, -5), dateAnswered: day(now, -6), raisedById: pm.id, raisedByName: pm.name, trimLinks: ["DOC26/11402"] } });
  await pdfAttachment(c, "RFI-023 tank floor survey.pdf", ["Tank 2 floor survey", "Surveyed floor RL 112.520", "Points at 2 m grid"], pm, { rfiId: rfi.id });
  await prisma.rfi.createMany({ data: [
    { ...P, rfiNumber: "RFI-024", subject: "Blower building door hardware", question: "Specification calls for keyed-alike locks; confirm GVW master key series.", raisedTo: "GVW Facilities", status: "OPEN", dateRaised: day(now, -4), dateRequired: day(now, 6), raisedById: pm.id, raisedByName: pm.name },
    { ...P, rfiNumber: "RFI-025", subject: "Cable tray route through existing switchroom", question: "Existing tray is full; can a new tray run above the MCC?", raisedTo: "Riverside Engineering", status: "OPEN", dateRaised: day(now, -15), dateRequired: day(now, -3), raisedById: pm.id, raisedByName: pm.name },
    { ...P, rfiNumber: "RFI-019", subject: "Handrail finish", question: "Galvanised or powder coated?", response: "Hot-dip galvanised to AS/NZS 4680.", raisedTo: "Riverside Engineering", status: "CLOSED", dateRaised: day(now, -60), dateAnswered: day(now, -55), raisedById: pm.id, raisedByName: pm.name },
  ] });
  await prisma.correspondence.createMany({ data: [
    { ...P, reference: "EC-L-044", direction: "INCOMING", correspondent: "Example Civil Pty Ltd", subject: "Notice of delay - blower delivery", summary: "Contractor gives notice under clause 34 of a delay to blower delivery.", dateSent: day(now, -22), responseDueDate: day(now, -8), status: "CLOSED", dateClosed: day(now, -10), loggedById: pm.id, loggedByName: pm.name },
    { ...P, reference: "GVW-L-112", direction: "OUTGOING", correspondent: "Example Civil Pty Ltd", subject: "Direction to re-sequence works", summary: "Superintendent's direction to install aeration pipework ahead of blowers.", dateSent: day(now, -10), status: "CLOSED", dateClosed: day(now, -10), loggedById: pm.id, loggedByName: pm.name },
    { ...P, reference: "NSC-0921", direction: "INCOMING", correspondent: "Northvale Shire Council", subject: "Haul route conditions", summary: "Council asks for a revised traffic management plan for the school zone.", dateSent: day(now, -5), responseDueDate: day(now, 9), status: "OPEN", loggedById: pm.id, loggedByName: pm.name },
  ] });

  // --- Safety, quality, environment
  await prisma.sqeRecord.createMany({ data: [
    { ...P, category: "SAFETY", severity: "MEDIUM", title: "Near miss - unsecured load on delivery truck", description: "Steel reinforcement shifted during unloading.", correctiveAction: "Delivery inspection added to gate checklist; toolbox talk held.", dateOccurred: day(now, -18), status: "CLOSED", dateClosed: day(now, -14), reportedById: pm.id, reportedByName: pm.name },
    { ...P, category: "QUALITY", severity: "HIGH", title: "Concrete cylinder results below 32 MPa at 28 days", description: "Two of six cylinders from the blower slab pour tested at 29 MPa.", correctiveAction: "Cores taken; engineer to assess. Hold point on slab loading.", dateOccurred: day(now, -9), status: "IN_PROGRESS", reportedById: pm.id, reportedByName: pm.name },
    { ...P, category: "ENVIRONMENT", severity: "LOW", title: "Silt fence damaged after storm", correctiveAction: "Fence repaired; sediment cleared from drain.", dateOccurred: day(now, -40), status: "CLOSED", dateClosed: day(now, -38), reportedById: pm.id, reportedByName: pm.name },
    { ...P, category: "QUALITY", severity: "MEDIUM", title: "Handrail weld spatter not removed", dateOccurred: day(now, -4), status: "OPEN", reportedById: pm.id, reportedByName: pm.name },
  ] });
  await prisma.qualityRequirement.createMany({ data: [
    { ...P, reference: "QA-01", deliverable: "Blower building structural concrete", requirementType: "Australian Standard", consequence: "Structural capacity not achieved; rework.", acceptanceCriteria: "f'c 32 MPa at 28 days; AS 1379 sampling; cover per drawings.", evidenceRequired: "Cylinder test certificates; pour records; ITP sign-off.", status: "IN_PROGRESS", ownerName: "Example Civil (QA Manager)", reviewer: pm.name, createdByName: pm.name },
    { ...P, reference: "QA-02", deliverable: "Aeration diffuser grid", requirementType: "Contract Specification", consequence: "Uneven aeration; process performance.", acceptanceCriteria: "Level within ±5 mm; clean-water test to manufacturer's curve.", evidenceRequired: "Survey record; clean-water test report.", status: "NOT_STARTED", ownerName: "Example Civil", reviewer: "T. Morgan", createdByName: pm.name },
    { ...P, reference: "QA-03", deliverable: "Detailed design package", requirementType: "GVW Internal Standard", consequence: "Design errors carried into construction.", acceptanceCriteria: "All sections complete; independent design review closed out.", evidenceRequired: "Signed review checklist; design review register.", status: "ACCEPTED", ownerName: "Riverside Engineering", reviewer: pm.name, createdByName: pm.name },
    { ...P, reference: "QA-04", deliverable: "Electrical switchboard", requirementType: "Australian Standard", acceptanceCriteria: "AS/NZS 61439 type tested; FAT witnessed.", evidenceRequired: "FAT report; type test certificate.", status: "UNDER_REVIEW", ownerName: "Example Civil", reviewer: "D. Kaur", createdByName: pm.name },
  ] });
  await prisma.environmentalMonitoringRecord.createMany({ data: [
    ...[-60, -45, -30, -15, -2].map((o, i) => ({ ...P, parameter: "Turbidity", location: "Discharge point SW1", monitoringDate: day(now, o), readingValue: [18, 22, 61, 25, 19][i], unit: "NTU", limitValue: 50, limitType: "MAX" as const, correctiveAction: i === 2 ? "Additional sediment basin installed; re-tested next day at 24 NTU." : null, monitoredById: pm.id, monitoredByName: pm.name })),
    ...[-30, -2].map((o, i) => ({ ...P, parameter: "Noise (LAeq 15 min)", location: "Nearest residence, River Rd", monitoringDate: day(now, o), readingValue: [52, 47][i], unit: "dB(A)", limitValue: 55, limitType: "MAX" as const, monitoredById: pm.id, monitoredByName: pm.name })),
    { ...P, parameter: "Dissolved oxygen", location: "Aeration tank 1", monitoringDate: day(now, -2), readingValue: 1.6, unit: "mg/L", limitValue: 2, limitType: "MIN", correctiveAction: "Operations increased blower 2 output during works.", monitoredById: pm.id, monitoredByName: pm.name },
  ] });
  await prisma.safetyInspection.createMany({ data: [
    { ...P, inspectionDate: day(now, -5), inspectionType: "Weekly site inspection", location: "Whole site", conductedBy: pm.name, score: 88, findings: "Housekeeping at blower building needs attention; one fire extinguisher tag out of date.", correctiveAction: "Clean-up by Friday; extinguisher retagged.", status: "IN_PROGRESS", recordedById: pm.id, recordedByName: pm.name },
    { ...P, inspectionDate: day(now, -33), inspectionType: "Confined space audit", location: "Aeration tank 1 wet well", conductedBy: "GVW Safety Advisor", score: 95, findings: "Permits and gas testing in order.", status: "CLOSED", dateClosed: day(now, -33), recordedById: pm.id, recordedByName: pm.name },
  ] });
  await prisma.trainingRecord.createMany({ data: [
    { ...P, personName: "B. Carter", company: "Example Civil", trainingType: "Confined space entry", completionDate: day(now, -300), expiryDate: day(now, 65), certificateNumber: "CSE-55201", recordedById: pm.id, recordedByName: pm.name },
    { ...P, personName: "R. Singh", company: "Example Civil", trainingType: "Working at heights", completionDate: day(now, -700), expiryDate: day(now, -5), certificateNumber: "WAH-11872", recordedById: pm.id, recordedByName: pm.name, notes: "Expired - refresher booked." },
    { ...P, personName: "A. Nguyen", company: "GVW", trainingType: "GVW site induction", completionDate: day(now, -220), recordedById: pm.id, recordedByName: pm.name },
  ] });
  await prisma.toolboxTalk.createMany({ data: [
    { ...P, talkDate: day(now, -14), topic: "Unloading deliveries safely", conductedBy: "B. Carter", attendees: "12 workers (sign-on sheet in TRIM)", keyPoints: "Check loads before releasing chains; exclusion zones.", recordedById: pm.id, recordedByName: pm.name },
    { ...P, talkDate: day(now, -2), topic: "Rock hammering - noise and vibration", conductedBy: "B. Carter", attendees: "8 workers", keyPoints: "Hours 7am-6pm; hearing protection; monitor at River Rd.", recordedById: pm.id, recordedByName: pm.name },
  ] });
  await prisma.subcontractor.createMany({ data: [
    { ...P, companyName: "Valley Electrical Services", trade: "Electrical", contactName: "P. Rossi", contactDetails: "0400 111 222", contractValue: 1240000, startDate: day(now, -120), endDate: day(now, 160), status: "ACTIVE", insuranceExpiry: day(now, 21), addedById: pm.id, addedByName: pm.name },
    { ...P, companyName: "Murray Concrete Pumping", trade: "Concrete", contractValue: 86000, startDate: day(now, -200), endDate: day(now, -20), status: "COMPLETED", insuranceExpiry: day(now, 200), addedById: pm.id, addedByName: pm.name },
    { ...P, companyName: "Apex Automation", trade: "SCADA integration", contractValue: 310000, startDate: day(now, 40), status: "ENGAGED", insuranceExpiry: day(now, 330), addedById: pm.id, addedByName: pm.name },
  ] });
  await prisma.performanceReview.createMany({ data: [
    { ...P, revieweeName: "Example Civil Pty Ltd", reviewPeriod: "Quarter 2", reviewDate: day(now, -40), qualityRating: 4, safetyRating: 4, timelinessRating: 3, communicationRating: 4, comments: "Good safety culture; programme updates late twice.", reviewedById: pm.id, reviewedByName: pm.name },
    { ...P, revieweeName: "Riverside Engineering Consultants", reviewPeriod: "Design phase", reviewDate: day(now, -230), qualityRating: 5, safetyRating: 4, timelinessRating: 3, communicationRating: 5, comments: "High-quality design; concept phase ran two weeks late.", reviewedById: pm.id, reviewedByName: pm.name },
  ] });
  await prisma.insuranceWarranty.createMany({ data: [
    { ...P, type: "INSURANCE", title: "Contract works insurance", provider: "Example Insurer Ltd", referenceNumber: "CWI-778812", coverageDetails: "Full contract sum plus 10%", startDate: day(now, -224), expiryDate: day(now, 230), createdById: pm.id, createdByName: pm.name },
    { ...P, type: "INSURANCE", title: "Public liability ($20M)", provider: "Example Insurer Ltd", referenceNumber: "PL-55102", startDate: day(now, -330), expiryDate: day(now, 35), createdById: pm.id, createdByName: pm.name },
  ] });
  await prisma.communityEnquiry.createMany({ data: [
    { ...P, reference: "CE-031", category: "NOISE", source: "Phone", contactName: "Resident, River Rd", description: "Rock hammering heard early morning.", dateReceived: day(now, -6), status: "RESOLVED", assignedTo: u.patel.name, resolution: "Confirmed hammering starts at 7am; resident given the works schedule.", dateResolved: day(now, -5), loggedById: pm.id, loggedByName: pm.name },
    { ...P, reference: "CE-032", category: "TRAFFIC", source: "Email", contactName: "Northvale Primary School", description: "Trucks on Smith St during school pick-up.", dateReceived: day(now, -3), status: "IN_PROGRESS", assignedTo: pm.name, loggedById: pm.id, loggedByName: pm.name },
    { ...P, reference: "CE-028", category: "DUST", source: "Phone", description: "Dust on parked cars near the site entrance.", dateReceived: day(now, -40), status: "CLOSED", resolution: "Water cart frequency increased.", dateResolved: day(now, -39), loggedById: pm.id, loggedByName: pm.name },
  ] });
  await prisma.permit.createMany({ data: [
    { ...P, title: "Works on roads permit", category: "Council", referenceNumber: "NSC-WOR-2291", issuingAuthority: "Northvale Shire Council", status: "APPROVED", dateApplied: day(now, -240), dateApproved: day(now, -228), expiryDate: day(now, 40), createdById: pm.id, createdByName: pm.name },
    { ...P, title: "EPA licence amendment (temporary bypass)", category: "Environmental", referenceNumber: "EPA-A-11872", issuingAuthority: "EPA Victoria", status: "PENDING", dateApplied: day(now, -20), createdById: pm.id, createdByName: pm.name },
    { ...P, title: "Cultural heritage management plan", category: "Heritage", referenceNumber: "CHMP-16220", issuingAuthority: "First Peoples - State Relations", status: "APPROVED", dateApplied: day(now, -480), dateApproved: day(now, -420), createdById: pm.id, createdByName: pm.name },
  ] });
  await prisma.defectItem.createMany({ data: [
    { ...P, title: "Honeycombing on clarifier wall (east)", location: "Clarifier 1", category: "Concrete", assignedTo: "Example Civil", dueDate: day(now, 14), status: "OPEN", dateRaised: day(now, -24), raisedById: pm.id, raisedByName: pm.name },
    { ...P, title: "Missing kick plate on walkway", location: "Clarifier 1 bridge", category: "Safety", assignedTo: "Example Civil", status: "RECTIFIED", dateRaised: day(now, -24), raisedById: pm.id, raisedByName: pm.name },
  ] });
  // The builder's portal account (contractor@example.com, the demo password),
  // with two RFIs and both defects shared.
  const contractor = await prisma.contractorAccount.upsert({
    where: { email: "contractor@example.com" },
    update: {},
    create: { company: "Example Civil", contactName: "T. Morgan", email: "contractor@example.com", passwordHash: await bcrypt.hash("ChangeMe123!", 10), isDemo: true, createdByName: pm.name },
  });
  await prisma.contractorAccess.create({ data: { contractorId: contractor.id, contractId: builder.id } });
  await prisma.rfi.updateMany({ where: { ...P, rfiNumber: "RFI-023" }, data: { contractorId: contractor.id } });
  await prisma.rfi.create({
    data: { ...P, rfiNumber: "RFI-026", subject: "Crane access for blower lift", question: "Please confirm the crane size and set-up area for the blower lift, and the hours River Road needs to be closed.", raisedTo: "Example Civil", contractorId: contractor.id, status: "OPEN", dateRaised: day(now, -2), dateRequired: day(now, 7), raisedById: pm.id, raisedByName: pm.name },
  });
  await prisma.defectItem.updateMany({ where: { ...P, assignedTo: "Example Civil" }, data: { contractorId: contractor.id } });
  const wall = await prisma.defectItem.findFirst({ where: { ...P, title: { startsWith: "Honeycombing" } } });
  await prisma.attachment.create({
    data: { ...P, ...writeDemoFile(p.id, ".png", demoPhotoPng(47)), originalName: "Clarifier wall east.png", mimeType: "image/png", defectId: wall!.id, uploadedById: pm.id, uploadedByName: pm.name },
  });
  await prisma.checklistItem.createMany({ data: [
    { ...P, phase: "COMMISSIONING", title: "Blower FAT witnessed", responsible: pm.name, dueDate: day(now, 30), status: "NOT_STARTED", createdById: pm.id, createdByName: pm.name },
    { ...P, phase: "COMMISSIONING", title: "SCADA point-to-point checks", responsible: "Apex Automation", dueDate: day(now, 120), status: "NOT_STARTED", createdById: pm.id, createdByName: pm.name },
    { ...P, phase: "COMMISSIONING", title: "Clarifier 1 wet commissioning", responsible: "T. Morgan", completedDate: day(now, -15), status: "COMPLETE", createdById: pm.id, createdByName: pm.name },
    { ...P, phase: "HANDOVER", title: "O&M manuals received", responsible: "Example Civil", dueDate: day(now, 160), status: "IN_PROGRESS", createdById: pm.id, createdByName: pm.name },
    { ...P, phase: "HANDOVER", title: "Operator training", responsible: "Example Civil", dueDate: day(now, 170), status: "NOT_STARTED", createdById: pm.id, createdByName: pm.name },
    { ...P, phase: "PROCUREMENT", title: "Procurement plan approved", completedDate: day(now, -300), status: "COMPLETE", createdById: pm.id, createdByName: pm.name },
    { ...P, phase: "PROCUREMENT", title: "Tender evaluation report approved", completedDate: day(now, -228), status: "COMPLETE", createdById: pm.id, createdByName: pm.name },
  ] });
  const tp = await prisma.tenderPackage.create({ data: { ...P, packageNumber: "TP-01", title: "Design & construct - main works", method: "SELECTIVE", status: "AWARDED", dateIssued: day(now, -290), closingDate: day(now, -255), submissionsReceived: 4, estimatedValue: 7400000, awardedTo: "Example Civil Pty Ltd", awardedValue: 7120000, dateAwarded: day(now, -226), managedById: pm.id, managedByName: pm.name,
    siteBriefingDate: day(now, -276), validityDays: 90, targetAwardDate: day(now, -230), criteria: DEMO_CRITERIA, panel: demoPanel(pm, u.thompson),
    recommendationReason: "Highest weighted score. The strongest methodology for tying in to the live plant, and 3.8% under the estimate.",
  } });
  await prisma.tenderSubmission.createMany({ data: [
    { tenderPackageId: tp.id, tendererName: "Example Civil Pty Ltd", dateReceived: day(now, -255), tenderPrice: 7120000, conforming: true, score: 86, rank: 1, recommended: true, scores: demoScores(9, 8.5, 8), createdById: pm.id, createdByName: pm.name },
    { tenderPackageId: tp.id, tendererName: "Goulburn Constructions", dateReceived: day(now, -255), tenderPrice: 6890000, conforming: true, score: 78, rank: 2, scores: demoScores(7, 5.5, 7.5), outcomeAdvisedDate: day(now, -224), createdById: pm.id, createdByName: pm.name, notes: "Lowest price; weaker methodology for live-plant tie-ins." },
    { tenderPackageId: tp.id, tendererName: "Plains Water Infrastructure", dateReceived: day(now, -255), tenderPrice: 7650000, conforming: true, score: 74, rank: 3, scores: demoScores(6.5, 6, 6.5), outcomeAdvisedDate: day(now, -224), createdById: pm.id, createdByName: pm.name },
    { tenderPackageId: tp.id, tendererName: "North East Civil", dateReceived: day(now, -256), tenderPrice: 6400000, conforming: false, score: 0, outcomeAdvisedDate: day(now, -224), createdById: pm.id, createdByName: pm.name, notes: "Non-conforming: no D&C design team nominated." },
  ] });
  const tp2 = await prisma.tenderPackage.create({ data: {
    ...P, packageNumber: "TP-02", title: "SCADA and telemetry upgrade", method: "SELECTIVE", status: "EVALUATION", dateIssued: day(now, -40), siteBriefingDate: day(now, -30),
    closingDate: day(now, -12), validityDays: 30, targetAwardDate: day(now, 14), estimatedValue: 420000, criteria: DEMO_CRITERIA, panel: demoPanel(pm, { name: "T. Morgan" }, "NOT_DECLARED"),
    managedById: pm.id, managedByName: pm.name,
  } });
  await prisma.tenderSubmission.createMany({ data: [
    { tenderPackageId: tp2.id, tendererName: "Northern Control Systems", dateReceived: day(now, -12), tenderPrice: 398500, conforming: true, scores: demoScores(8.5, 8, 9), createdById: pm.id, createdByName: pm.name },
    { tenderPackageId: tp2.id, tendererName: "Example Automation", dateReceived: day(now, -13), tenderPrice: 372000, conforming: true, scores: demoScores(7, 6, 8), createdById: pm.id, createdByName: pm.name },
    { tenderPackageId: tp2.id, tendererName: "Plains Telemetry", dateReceived: day(now, -12), tenderPrice: 441200, conforming: true, scores: { experience: 7.5 }, createdById: pm.id, createdByName: pm.name },
    { tenderPackageId: tp2.id, tendererName: "Riverside Electrical", stage: "DECLINED", createdById: pm.id, createdByName: pm.name, notes: "No capacity before autumn." },
  ] });
  // What each panel member gave, before the final scores are agreed.
  const own: Record<string, [ReturnType<typeof demoScores>, ReturnType<typeof demoScores>]> = {
    "Northern Control Systems": [demoScores(8, 8, 9), demoScores(9, 8, 9)],
    "Example Automation": [demoScores(7, 6.5, 8), demoScores(7, 5.5, 8)],
    "Plains Telemetry": [demoScores(7.5, 6, 7), demoScores(7.5, 7, 7.5)],
  };
  for (const s of await prisma.tenderSubmission.findMany({ where: { tenderPackageId: tp2.id, stage: "SUBMITTED" } })) {
    const [chair, technical] = own[s.tendererName];
    const by = { tenderSubmissionId: s.id, enteredById: pm.id, enteredByName: pm.name };
    await prisma.tenderPanelScore.createMany({ data: [{ ...by, memberId: "chair", scores: chair }, { ...by, memberId: "technical", scores: technical }] });
  }
  const winner = await prisma.tenderSubmission.findFirstOrThrow({ where: { tenderPackageId: tp.id, recommended: true } });
  await prisma.approvalRequest.create({ data: { ...P, entityType: "tenderAward", entityId: tp.id, subjectId: winner.id, entityLabel: "Tender award: TP-01 Design & construct - main works to Example Civil Pty Ltd", amount: 7120000, requestedById: pm.id, requestedByName: pm.name, approverId: u.admin.id, approverName: u.admin.name, status: "APPROVED", decisionComment: "Approved. Evaluation report reviewed.", decidedAt: day(now, -228), ...at(now, -230) } });
  await prisma.tenderLogEntry.createMany({ data: [
    { tenderPackageId: tp2.id, kind: "QUERY", reference: "1", subject: "Can the existing radio masts be reused?", raisedBy: "Example Automation", date: day(now, -28), response: "Yes, see Addendum 1.", responseDate: day(now, -25), createdById: pm.id, createdByName: pm.name },
    { tenderPackageId: tp2.id, kind: "ADDENDUM", reference: "1", subject: "Existing radio masts to be reused; mast drawings added", date: day(now, -25), createdById: pm.id, createdByName: pm.name },
  ] });

  // --- Ideas, notes, comments, lessons
  await prisma.projectNote.createMany({ data: [
    { ...P, title: "Temporary aeration options", body: "Hire 2 x 75 kW blowers if delivery slips past 1 Feb. See [[Blower delivery tracking]].", tags: ["process", "contingency"], color: "blue", pinned: true, createdById: pm.id, createdByName: pm.name },
    { ...P, title: "Blower delivery tracking", body: "Supplier says vessel departs 12th. Weekly call Mondays.", tags: ["procurement"], color: "yellow", createdById: pm.id, createdByName: pm.name },
    { ...P, title: "Ideas for the handover", body: "Short video walkthrough for operators; laminated isolation diagrams in each building.", tags: ["handover", "operations"], color: "green", createdById: pm.id, createdByName: pm.name },
  ] });
  await prisma.comment.createMany({ data: [
    { ...P, entityType: "variation", entityId: v3.id, entityLabel: "VAR-003 Relocate RAS pump control panel", body: `@${u.thompson.name} can you confirm Operations are happy to fund this from contingency?`, authorId: pm.id, authorName: pm.name, mentionIds: [u.thompson.id], createdAt: day(now, -8) },
    { ...P, entityType: "variation", entityId: v3.id, entityLabel: "VAR-003 Relocate RAS pump control panel", body: "Yes, Operations support it. Go ahead once priced.", authorId: u.thompson.id, authorName: u.thompson.name, createdAt: day(now, -7) },
    { ...P, entityType: "risk", entityId: risks[0].id, entityLabel: risks[0].title, body: `@${u.patel.name} heads up: we may need the hire blowers in February. Can you check the community notice covers extra noise?`, authorId: pm.id, authorName: pm.name, mentionIds: [u.patel.id], createdAt: day(now, -2) },
  ] });
  await prisma.lessonLearned.createMany({ data: [
    { ...P, assetType: "Treatment Plant", type: "NEGATIVE", title: "Allow for long-lead overseas equipment in the programme", category: "Procurement", description: "Blowers had a 26-week lead time not reflected in the tender programme.", recommendation: "Require long-lead item schedules at tender and track them monthly.", createdById: pm.id, createdByName: pm.name, ownerName: pm.name, dueDate: day(now, 60), periscopeRef: "PSC-LL-0142" },
    { ...P, assetType: "Treatment Plant", type: "POSITIVE", title: "Joint isolation planning with Operations", category: "Safety", description: "Tie-ins planned jointly ran without incident.", recommendation: "Make joint tie-in workshops standard for live-plant projects.", createdById: pm.id, createdByName: pm.name, ownerName: "T. Morgan", pscReviewed: true },
  ] });

  // --- Gateways and audit
  await sizing(c, { budget: "HIGH", scope: "HIGH", quality: "HIGH", changeImpact: "MODERATE", understanding: "MODERATE", deadlines: "MODERATE", dependencies: "HIGH", teamSize: "HIGH", stakeholders: "HIGH", domainExperience: "LOW", safety: "HIGH", environment: "MODERATE", reputation: "MODERATE" }, pm);
  const people = { pm, sponsor: "General Manager Operations", director: u.thompson.name };
  await endorsedGateway(c, 1, -600, people);
  await endorsedGateway(c, 2, -500, people);
  await endorsedGateway(c, 3, -320, people, { conditions: "Operations to review the control philosophy before tender." });
  await endorsedGateway(c, 4, -230, people);
  await trackerDocs(c, [
    ["bcc", "COMPLETE", "DOC24/30115", -610], ["pbc", "COMPLETE", "DOC24/51172", -505], ["npv", "COMPLETE", "DOC24/51190", -505],
    ["dbc", "COMPLETE", "DOC25/08821", -330], ["procurementPlan", "COMPLETE", "DOC25/22140", -295], ["bcVariation", "COMPLETE", "DOC26/02215", -140],
    ["workpaper", "IN_PROGRESS", "https://sharepoint.example.com/sites/APD/Northvale/Workpaper", null],
  ], pm);
  await prisma.benefit.createMany({ data: [
    { ...P, reference: "B-01", originalProblem: "Plant at 96% of hydraulic capacity; growth will exceed it by 2028.", description: "Increase treatment capacity from 12 ML/d to 16 ML/d by practical completion.", metrics: "Average dry weather flow treated; licence compliance.", timeframe: "12 months after practical completion", ownerName: "T. Morgan", status: "ON_TRACK", createdByName: pm.name },
    { ...P, reference: "B-02", originalProblem: "Old blowers use 40% of plant power.", description: "Cut aeration energy use by 20% (kWh per ML treated) within 12 months.", metrics: "kWh/ML from SCADA, monthly.", timeframe: "12 months", ownerName: "T. Morgan", status: "TOO_EARLY", createdByName: pm.name },
  ] });
  await prisma.landIssue.create({ data: { ...P, landowner: "J. & M. Hartley", propertyAddress: "220 River Rd, Northvale", description: "Temporary access across the paddock for the outfall pipeline inspection.", status: "IN_PROGRESS", dateIdentified: day(now, -30), targetResolutionDate: day(now, 20), comments: "Licence agreement with the landowner's solicitor.", createdByName: pm.name } });
  await prisma.auditCheck.create({ data: { ...P, checkKey: "land.issues", status: "DONE", note: "Licence agreed in principle; signature due this month.", updatedByName: pm.name } });

  // --- Monthly reports, the last three months (the oldest two logged)
  await monthlyReports(c, [3, 2, 1], {
    logged: 2,
    author: pm,
    extra: (r, i) => {
      r.projectDirectorTitle = "Manager Project Delivery";
      r.projectSponsorTitle = "General Manager Operations";
      r.businessCaseDoc = "DOC25/08821";
      r.budgetApprovalDoc = "DOC26/02215";
      r.corporatePlanApproved = 4200000;
      r.corporatePlanNotes = "Corporate Plan 26-27";
      r.budgetHealth = i === 2 ? "Yellow" : "Green";
      r.budgetComments = i === 2 ? "Forecast within budget but contingency drawdown is 58%; VAR-003 and EOT-03 pending." : "";
      r.scheduleHealth = "Yellow";
      r.scheduleComments = "Blower delivery delay (11 days) on the critical path; EOT-03 under assessment.";
      r.forecastChangeNotes = i === 2 ? "Blower payment moved one month later with delivery." : "";
      r.documents = [
        { description: "Business Case/Justification Report", reference: "DOC25/08821" },
        { description: "Latest Project Amendment Advice", reference: "DOC26/02215" },
        { description: "Latest Board Papers", reference: "DOC26/09950" },
        { description: "Latest Schedule/Program (Optional)", reference: "DOC26/11870" },
      ];
    },
  });

  await activity(c, [
    [-226, pm, "awarded tender TP-01 to Example Civil Pty Ltd"],
    [-140, pm, "changed Approved Budget from $8,500,000 to $8,900,000"],
    [-70, pm, "approved EOT-02 (21 days)"],
    [-24, pm, "logged a site visit with 2 photos"],
    [-9, pm, "added variation VAR-003"],
    [-7, pm, "added meeting minutes: Site meeting #18"],
    [-3, pm, "logged a site visit with 3 photos"],
  ]);
}
