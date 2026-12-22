import { FormEvent, ReactNode, useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import gvwLogo from "../assets/gvw-logo.webp";
import { formatCurrency, formatDate } from "../format";
import { SharedRecord } from "../share/api";
import SharedRecordView from "../share/SharedRecordView";
import { getPortal, getPortalRecord, getSetup, Portal, PortalProject, recordPath, respondInPortal, setPassword, SignedOut, signIn, signOut } from "./api";

// The contractor portal: one sign-in for a contractor to see and answer their
// RFIs and defects, and follow their payment claims, across their projects.
// It stands apart from the dashboard and only talks to /api/contractor.

function Frame({ company, onSignOut, children }: { company?: string; onSignOut?: () => void; children: ReactNode }) {
  useEffect(() => {
    document.title = "GVW contractor portal";
  }, []);
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 py-6 px-4">
      <div className="max-w-4xl mx-auto space-y-5">
        <header className="flex flex-wrap items-center gap-3">
          <Link to="/contractor" className="flex items-center gap-3">
            <img src={gvwLogo} alt="Goulburn Valley Water" className="h-12 w-auto" />
            <div>
              <div className="text-xs uppercase tracking-wider text-slate-600 dark:text-slate-400">Contractor portal</div>
              {company && <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{company}</div>}
            </div>
          </Link>
          {onSignOut && (
            <button type="button" onClick={onSignOut} className="ml-auto text-sm text-blue-700 dark:text-blue-300 hover:underline">
              Sign out
            </button>
          )}
        </header>
        <main className="space-y-5">{children}</main>
      </div>
    </div>
  );
}

const input = "mt-1 w-full rounded-lg border border-slate-300 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 px-3 py-2 text-sm";
const label = "block text-sm font-medium text-slate-700 dark:text-slate-200";
const button = "w-full px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50";

function SignIn({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPasswordText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email, password);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't sign in.");
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="card p-6 space-y-4 max-w-sm mx-auto">
      <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Sign in</h1>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <label className={label}>
        Email
        <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      </label>
      <label className={label}>
        Password
        <input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPasswordText(e.target.value)} className={input} />
      </label>
      <button type="submit" disabled={busy} className={button}>{busy ? "Signing in…" : "Sign in"}</button>
      <p className="text-xs text-slate-600 dark:text-slate-400">Forgotten your password? Ask your GVW contact for a new link. GVW staff sign in at the <Link to="/login" className="underline">dashboard</Link>.</p>
    </form>
  );
}

export function ContractorSetupPage() {
  const { token = "" } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const [who, setWho] = useState<{ company: string; contactName: string; email: string; minPassword: number } | null>(null);
  const [first, setFirst] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    getSetup(token).then(setWho).catch((e) => setError(e instanceof Error ? e.message : "This link can't be opened."));
  }, [token]);
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (first !== again) return setError("The two passwords don't match.");
    setBusy(true);
    setError(null);
    try {
      await setPassword(token, first);
      navigate("/contractor", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't save it.");
      setBusy(false);
    }
  }
  return (
    <Frame company={who?.company}>
      <form onSubmit={submit} className="card p-6 space-y-4 max-w-sm mx-auto">
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Set your password</h1>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        {who && (
          <>
            <p className="text-sm text-slate-700 dark:text-slate-200">Hello {who.contactName}. You'll sign in with <strong>{who.email}</strong>.</p>
            <input type="email" autoComplete="username" value={who.email} readOnly hidden />
            <label className={label}>
              New password (at least {who.minPassword} characters)
              <input type="password" required minLength={who.minPassword} autoComplete="new-password" value={first} onChange={(e) => setFirst(e.target.value)} className={input} />
            </label>
            <label className={label}>
              The same again
              <input type="password" required autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} className={input} />
            </label>
            <button type="submit" disabled={busy} className={button}>{busy ? "Saving…" : "Save and sign in"}</button>
          </>
        )}
      </form>
    </Frame>
  );
}

const TODO = "bg-amber-50 text-amber-800 dark:bg-amber-500/15 dark:text-amber-200";
const DONE = "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200";
const OTHER = "bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200";
const STATUS: Record<string, [string, string]> = {
  "rfi OPEN": ["Needs your answer", TODO],
  "rfi ANSWERED": ["Answered", DONE],
  "rfi CLOSED": ["Closed", OTHER],
  "defect OPEN": ["To fix", TODO],
  "defect DISPUTED": ["Disputed", TODO],
  "defect RECTIFIED": ["Fixed, GVW to check", DONE],
  "defect VERIFIED": ["Closed", OTHER],
  "claim SUBMITTED": ["With GVW", OTHER],
  "claim CERTIFIED": ["Certified", DONE],
  "claim DISPUTED": ["Disputed", TODO],
  "claim PAID": ["Paid", DONE],
};
function Status({ of, status }: { of: string; status: string }) {
  const [text, cls] = STATUS[`${of} ${status}`] ?? [status, OTHER];
  return <span className={`shrink-0 text-xs font-medium rounded-full px-2 py-0.5 ${cls}`}>{text}</span>;
}

function Row({ to, title, of, status, notes }: { to: string; title: string; of: string; status: string; notes: (string | false | null)[] }) {
  return (
    <li>
      <Link to={to} className="flex items-start gap-3 py-3 -mx-2 px-2 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-700/50">
        <span className="flex-1 min-w-0">
          <span className="block text-sm font-medium text-slate-900 dark:text-slate-100 break-words">{title}</span>
          <span className="block text-xs text-slate-600 dark:text-slate-300 mt-0.5">{notes.filter(Boolean).join(" · ")}</span>
        </span>
        <Status of={of} status={status} />
      </Link>
    </li>
  );
}

const isTodo = (s: string) => s === "OPEN" || s === "DISPUTED";
// What needs doing first, then newest.
const todoFirst = <T extends { status: string }>(rows: T[]) => [...rows].sort((a, b) => Number(isTodo(b.status)) - Number(isTodo(a.status)));
const late = (date: string | null, status: string) => !!date && isTodo(status) && date.slice(0, 10) < new Date().toLocaleDateString("en-CA");
const due = (date: string | null, status: string) => date && `${late(date, status) ? "Overdue, was due" : "Due"} ${formatDate(date)}`;

function ProjectCard({ project: p }: { project: PortalProject }) {
  const heading = "text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 mt-5";
  const empty = "text-sm text-slate-600 dark:text-slate-300 py-2";
  return (
    <section className="card p-5" aria-label={p.name}>
      <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">{p.name}</h2>
      <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
        {[...p.contracts.map((c) => c.number ?? c.name), p.contact && `GVW contact: ${p.contact}`].filter(Boolean).join(" · ")}
      </p>

      <h3 className={heading}>RFIs</h3>
      {p.rfis.length === 0 ? <p className={empty}>None.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {todoFirst(p.rfis).map((r) => <Row key={r.id} to={`/contractor/rfi/${r.id}`} title={`${r.rfiNumber}: ${r.subject}`} of="rfi" status={r.status} notes={[`Raised ${formatDate(r.dateRaised)}`, due(r.dateRequired, r.status)]} />)}
        </ul>
      )}

      <h3 className={heading}>Defects</h3>
      {p.defects.length === 0 ? <p className={empty}>None.</p> : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {todoFirst(p.defects).map((d) => <Row key={d.id} to={`/contractor/defect/${d.id}`} title={d.title} of="defect" status={d.status} notes={[d.location, `Raised ${formatDate(d.dateRaised)}`, due(d.dueDate, d.status)]} />)}
        </ul>
      )}

      <h3 className={heading}>Payment claims</h3>
      {p.claims.length === 0 ? <p className={empty}>None.</p> : (
        <div className="overflow-x-auto -mx-5 px-5">
          <table className="min-w-full text-sm mt-1">
            <thead className="text-xs text-slate-600 dark:text-slate-300">
              <tr>
                <th className="py-2 pr-4 text-left font-medium">Claim</th>
                <th className="py-2 pr-4 text-left font-medium">Submitted</th>
                <th className="py-2 pr-2 sm:pr-4 text-right font-medium">Claimed</th>
                <th className="py-2 pr-2 sm:pr-4 text-right font-medium">Certified</th>
                <th className="hidden sm:table-cell py-2 text-left font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-700 text-slate-800 dark:text-slate-100">
              {p.claims.map((c) => (
                <tr key={c.id}>
                  <td className="py-2 pr-2 sm:pr-4 align-top whitespace-nowrap">
                    {c.claimNumber}
                    <div className="sm:hidden mt-1"><Status of="claim" status={c.status} /></div>
                    {p.contracts.length > 1 && <div className="text-xs text-slate-600 dark:text-slate-300">{p.contracts.find((x) => x.id === c.contractId)?.number}</div>}
                  </td>
                  <td className="py-2 pr-2 sm:pr-4 align-top whitespace-nowrap">{formatDate(c.dateSubmitted)}</td>
                  <td className="py-2 pr-2 sm:pr-4 text-right align-top tabular-nums">{formatCurrency(c.claimedAmount)}</td>
                  <td className="py-2 pr-2 sm:pr-4 text-right align-top tabular-nums">{c.certifiedAmount === null ? "–" : formatCurrency(c.certifiedAmount)}</td>
                  <td className="hidden sm:table-cell py-2 whitespace-nowrap">
                    <Status of="claim" status={c.status} />
                    {c.status === "PAID" && c.datePaid && <span className="ml-2 text-xs text-slate-600 dark:text-slate-300">{formatDate(c.datePaid)}</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function ContractorPortalPage() {
  const [portal, setPortal] = useState<Portal | null>(null);
  const [state, setState] = useState<"loading" | "signedOut" | "ready">("loading");
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    getPortal()
      .then((p) => {
        setPortal(p);
        setState("ready");
      })
      .catch((e) => (e instanceof SignedOut ? setState("signedOut") : setError(e instanceof Error ? e.message : "Couldn't load. Try again.")));
  }, []);
  useEffect(load, [load]);

  if (state === "signedOut") return <Frame><SignIn onDone={load} /></Frame>;
  const todo = portal?.projects.reduce((n, p) => n + p.rfis.filter((r) => r.status === "OPEN").length + p.defects.filter((d) => isTodo(d.status)).length, 0) ?? 0;
  return (
    <Frame
      company={portal?.company}
      onSignOut={portal ? async () => {
        await signOut();
        setPortal(null);
        setState("signedOut");
      } : undefined}
    >
      {error && <p role="alert" className="card p-5 text-sm text-red-700 dark:text-red-400">{error}</p>}
      {!portal && !error && <div className="card shimmer h-48" aria-busy="true" />}
      {portal && (
        <>
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {todo === 0 ? "Nothing is waiting on you" : `${todo} ${todo === 1 ? "item needs" : "items need"} your attention`}
          </h1>
          {portal.projects.length === 0 && <p className="card p-5 text-sm text-slate-700 dark:text-slate-200">No contracts are linked to your account yet. Your GVW contact can add them.</p>}
          {portal.projects.map((p) => <ProjectCard key={p.id} project={p} />)}
        </>
      )}
    </Frame>
  );
}

export function ContractorRecordPage() {
  const { type = "", id = "" } = useParams<{ type: string; id: string }>();
  const [record, setRecord] = useState<SharedRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signedOut, setSignedOut] = useState(false);
  const load = useCallback(async () => {
    try {
      setRecord(await getPortalRecord(type, id));
      setSignedOut(false);
    } catch (e) {
      if (e instanceof SignedOut) setSignedOut(true);
      else setError(e instanceof Error ? e.message : "Couldn't load it.");
    }
  }, [type, id]);
  useEffect(() => void load(), [load]);

  if (signedOut) return <Frame><SignIn onDone={load} /></Frame>;
  return (
    <Frame>
      <Link to="/contractor" className="inline-block text-sm text-blue-700 dark:text-blue-300 hover:underline">← All your items</Link>
      {error && <p role="alert" className="card p-5 text-sm text-slate-700 dark:text-slate-200">{error}</p>}
      {!record && !error && <div className="card shimmer h-48" aria-busy="true" />}
      {record && (
        <SharedRecordView
          record={record}
          subtitle={[record.projectName, record.contact && `GVW contact: ${record.contact}`].filter(Boolean).join(" · ")}
          fileHref={(f) => `${recordPath(type, id)}/files/${f}`}
          onRespond={async (form) => {
            const r = await respondInPortal(type, id, form);
            await load();
            return r;
          }}
        />
      )}
    </Frame>
  );
}
