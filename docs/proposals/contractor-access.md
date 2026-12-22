# Contractor access — options (December 2026)

Tool suggestion, 1 Dec 2026: *"Investigate how contractors could access select
parts of a project during the implementation stage."* This is the
investigation. **Option A (share links for RFIs and defects) was built in 5.3.0.
A contractor portal, a narrower version of option B, was built in 5.8.0**;
option C is not built.

The portal has separate contractor accounts rather than a fourth role, so no
existing route can reach or be reached by one. It covers RFIs, defects and
(view only) payment claims. Still to settle before contractors use it from
outside GVW: publishing the app over HTTPS and the cyber security check (see
"Exposure"), and two-factor sign-in for contractors, which it doesn't have.

## Where the dashboard is today

- **Accounts:** everyone has the same three roles — Admin, Member, Viewer. A
  Viewer can read *every* project, including budgets, cash flow, risks, tenders
  and other contractors' payment claims. There is no per-project access.
- **Sign-in:** email and password, optional TOTP two-factor, failed logins
  throttled. No single sign-on.
- **Reach:** it runs on GVW's internal network. A contractor can't reach it from
  their own office or site, and the auth cookie is only marked *Secure* when
  the app runs in production mode behind HTTPS.
- **Sensitive data on one page:** a project page mixes things a contractor
  should see (RFIs, defects, site photos) with things they must not (budget,
  tender assessments, risk register, internal notes, the procurement lock added
  in this release).

So "give the contractor a Viewer login" would show them the whole portfolio.
Contractor access needs a deliberate design.

## What contractors would actually use

During implementation, contractor-facing records are:

| Record | Contractor does | Notes |
| --- | --- | --- |
| RFIs | Raise, attach drawings, read GVW's response | The obvious first win |
| Defects & punch list | See items raised against them, mark rectified with photos | GVW closes them |
| Payment claims | Submit a claim with backup; see certified amounts | Their own contract only |
| Site diary / toolbox talks / SQE incidents | Record them | Safety incidents need GVW notification |
| Programme / milestones | Read; propose updated forecast dates | GVW accepts changes |
| Shared documents & meeting minutes | Read what's been shared with them | Opt-in per document |

They must never see: budgets, cash flow, contingency, variations under
negotiation, risk register, tenders and tender assessments, other contractors,
monthly reports, gateway assessments, lessons learned, notes, the AI assistant
or the portfolio dashboard.

## Options

### A. Share links, no accounts (smallest step)

GVW sends a contractor a signed link to **one record** (an RFI, a defect, a
payment claim request). The link opens a cut-down page where they can respond
and upload files. It expires (e.g. 14 days) and can be revoked.

- **For:** no accounts to manage, nothing else is ever exposed, quick to build
  (about a week). It fixes the RFI and defect back-and-forth by email.
- **Against:** whoever holds the link can use it, and every record needs its own
  link. It still needs the app reachable from outside GVW (see "Exposure").

### B. A Contractor role scoped to projects (the full answer)

A fourth role, **Contractor**, plus a project membership table: a contractor
account is linked to one company and to the projects/contracts it works on.
The server enforces an allow-list. Contractors only reach the routes and records
in the table above, filtered to their own contract. Everything else returns 403,
in the same way the procurement lock is enforced now.

- **For:** proper accounts with 2FA, an audit trail per person, and one login
  across their projects.
- **Against:** a real piece of work (about 3–4 weeks). Every existing route
  needs checking, and account administration is ongoing.

### C. Microsoft Entra ID guest accounts (B2B) with single sign-on

Contractors are invited as guests in GVW's Microsoft 365 tenant and sign in
with their own work account. The dashboard trusts Entra ID (OpenID Connect)
and maps guests to the Contractor role from option B.

- **For:** IT controls who has access (invite, expiry, conditional access, MFA).
  This is the standard way GVW already shares SharePoint with external parties,
  and it pairs with SharePoint sync for monthly reports.
- **Against:** it needs GVW IT. It includes option B's work plus SSO
  (about 1–2 weeks more).

## Exposure (needed by every option)

Contractors are outside GVW's network, so any option needs:

- an HTTPS address reachable from the internet (GVW's reverse proxy/DMZ, or
  Entra ID Application Proxy, which keeps the server internal);
- production mode (Secure cookies), HTTPS-only cookies and a shorter session
  for external users;
- a check from GVW's cyber security team. The data is OFFICIAL; procurement and
  commercial records are OFFICIAL: Sensitive.

## Recommendation

1. **Now:** option A for RFIs and defects. It's small, low-risk, and tests the
   need with real contractors.
2. **If it's used:** option B, behind option C's sign-in if GVW IT supports
   guest access (preferred), or local accounts with mandatory 2FA if not.
3. Before any of it: agree exposure and data classification with GVW IT, and
   add a line to contracts about using the portal.

Questions to settle first: which contracts and records contractors should see,
whether GVW IT will publish the app externally (and how), and who administers
contractor accounts.
