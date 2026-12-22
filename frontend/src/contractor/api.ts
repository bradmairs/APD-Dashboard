import { handle, SharedRecord } from "../share/api";

// ---- The contractor's side (the portal itself) ----
export interface PortalClaim {
  id: string;
  contractId: string | null;
  claimNumber: string;
  periodEnding: string | null;
  claimedAmount: string;
  certifiedAmount: string | null;
  status: "SUBMITTED" | "CERTIFIED" | "DISPUTED" | "PAID";
  dateSubmitted: string;
  dateCertified: string | null;
  datePaid: string | null;
}
export interface PortalProject {
  id: string;
  name: string;
  contact: string | null;
  contracts: { id: string; number: string | null; name: string }[];
  rfis: { id: string; rfiNumber: string; subject: string; status: "OPEN" | "ANSWERED" | "CLOSED"; dateRaised: string; dateRequired: string | null }[];
  defects: { id: string; title: string; location: string | null; status: "OPEN" | "RECTIFIED" | "VERIFIED" | "DISPUTED"; dateRaised: string; dueDate: string | null }[];
  claims: PortalClaim[];
}
export interface Portal {
  company: string;
  contactName: string;
  projects: PortalProject[];
}

export class SignedOut extends Error {}

const B = "/api/contractor";
const post = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const signedIn = async <T,>(res: Response) => {
  if (res.status === 401) throw new SignedOut("Sign in to continue.");
  return handle<T>(res);
};

export const signIn = (email: string, password: string) => fetch(`${B}/sign-in`, post({ email, password })).then((r) => handle<{ ok: true }>(r));
export const signOut = () => fetch(`${B}/sign-out`, { method: "POST" });
export const getSetup = (token: string) =>
  fetch(`${B}/setup/${encodeURIComponent(token)}`).then((r) => handle<{ company: string; contactName: string; email: string; minPassword: number }>(r));
export const setPassword = (token: string, password: string) => fetch(`${B}/setup/${encodeURIComponent(token)}`, post({ password })).then((r) => handle<{ ok: true }>(r));
export const getPortal = () => fetch(`${B}/records`).then((r) => signedIn<Portal>(r));
export const recordPath = (type: string, id: string) => `${B}/records/${encodeURIComponent(type)}/${encodeURIComponent(id)}`;
export const getPortalRecord = (type: string, id: string) => fetch(recordPath(type, id)).then((r) => signedIn<SharedRecord>(r));
export const respondInPortal = (type: string, id: string, form: FormData) =>
  fetch(`${recordPath(type, id)}/respond`, { method: "POST", body: form }).then((r) => signedIn<{ files: number }>(r));

// ---- GVW's side ----
export interface ContractOption {
  id: string;
  partyName: string;
  contractNumber: string | null;
  project: { id: string; name: string };
}
export interface ContractorAccount {
  id: string;
  company: string;
  contactName: string;
  email: string;
  active: boolean;
  isDemo: boolean;
  hasPassword: boolean;
  setupPending: boolean;
  lastSignInAt: string | null;
  contracts: ContractOption[];
}
export interface SetupLink {
  path: string;
  base: string | null;
  days: number;
}
export interface AccountDetails {
  company: string;
  contactName: string;
  email: string;
}
const C = "/api/contractors";
const put = (body: unknown): RequestInit => ({ ...post(body), method: "PUT" });

export const getContractors = () => fetch(C).then((r) => handle<ContractorAccount[]>(r));
export const getContractOptions = () => fetch(`${C}/contracts`).then((r) => handle<ContractOption[]>(r));
export const addContractor = (data: AccountDetails) => fetch(C, post(data)).then((r) => handle<{ id: string; setup: SetupLink; accounts: ContractorAccount[] }>(r));
export const updateContractor = (id: string, data: AccountDetails) => fetch(`${C}/${id}`, put(data)).then((r) => handle<ContractorAccount[]>(r));
export const setContractorActive = (id: string, active: boolean) => fetch(`${C}/${id}/active`, put({ active })).then((r) => handle<ContractorAccount[]>(r));
export const newSetupLink = (id: string) => fetch(`${C}/${id}/setup-link`, { method: "POST" }).then((r) => handle<{ setup: SetupLink; accounts: ContractorAccount[] }>(r));
export const setContractorContracts = (id: string, contractIds: string[], shareOpen: boolean) =>
  fetch(`${C}/${id}/contracts`, put({ contractIds, shareOpen })).then((r) => handle<{ accounts: ContractorAccount[]; shared: number }>(r));

export interface ContractorChoice {
  id: string;
  company: string;
  active: boolean;
}
export const getContractorChoices = (projectId: string) => fetch(`${C}/options?projectId=${encodeURIComponent(projectId)}`).then((r) => handle<ContractorChoice[]>(r));
