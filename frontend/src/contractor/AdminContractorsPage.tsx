import { FormEvent, useEffect, useState } from "react";
import AppLayout from "../components/AppLayout";
import { useConfirm } from "../confirm/ConfirmContext";
import { formatDate } from "../format";
import {
  AccountDetails, addContractor, ContractOption, ContractorAccount, getContractOptions, getContractors,
  newSetupLink, setContractorActive, setContractorContracts, SetupLink, updateContractor,
} from "./api";

const input = "mt-1 w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm font-normal";
const primary = "px-3 py-1.5 text-sm rounded bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50";
const secondary = "px-3 py-1.5 text-sm rounded border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700";
const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

function DetailsForm({ account, onSave, onCancel }: { account?: ContractorAccount; onSave: (d: AccountDetails) => Promise<void>; onCancel: () => void }) {
  const [data, setData] = useState<AccountDetails>({ company: account?.company ?? "", contactName: account?.contactName ?? "", email: account?.email ?? "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const field = (key: keyof AccountDetails, label: string, type = "text") => (
    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
      {label}
      <input required type={type} value={data[key]} onChange={(e) => setData({ ...data, [key]: e.target.value })} className={input} />
    </label>
  );
  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSave(data);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="space-y-3">
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <div className="grid sm:grid-cols-3 gap-3">
        {field("company", "Company")}
        {field("contactName", "Person's name")}
        {field("email", "Email", "email")}
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={primary}>{account ? "Save" : "Add contractor"}</button>
        <button type="button" onClick={onCancel} className={secondary}>Cancel</button>
      </div>
    </form>
  );
}

function ContractsForm({ account, options, onSave, onCancel }: { account: ContractorAccount; options: ContractOption[]; onSave: (ids: string[], shareOpen: boolean) => Promise<void>; onCancel: () => void }) {
  const [chosen, setChosen] = useState(() => new Set(account.contracts.map((c) => c.id)));
  const [find, setFind] = useState("");
  const [shareOpen, setShareOpen] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const q = find.trim().toLowerCase();
  const shown = options.filter((o) => chosen.has(o.id) || [o.partyName, o.contractNumber, o.project.name].some((t) => t?.toLowerCase().includes(q)));
  const adding = [...chosen].some((id) => !account.contracts.some((c) => c.id === id));
  async function save() {
    setBusy(true);
    setError(null);
    try {
      await onSave([...chosen], adding && shareOpen);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600 dark:text-slate-300">
        Choose {account.company}'s own contracts. They'll see every payment claim on them (number, dates, amounts and status, not notes).
      </p>
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
      <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a contract or project" aria-label="Find a contract or project" className={input} />
      <ul className="max-h-64 overflow-y-auto space-y-1">
        {shown.map((o) => (
          <li key={o.id}>
            <label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100 py-1">
              <input
                type="checkbox"
                className="mt-1"
                checked={chosen.has(o.id)}
                onChange={(e) => setChosen((prev) => {
                  const next = new Set(prev);
                  if (e.target.checked) next.add(o.id);
                  else next.delete(o.id);
                  return next;
                })}
              />
              <span>{o.partyName}{o.contractNumber && ` (${o.contractNumber})`}<span className="block text-xs text-slate-600 dark:text-slate-400">{o.project.name}</span></span>
            </label>
          </li>
        ))}
        {shown.length === 0 && <li className="text-sm text-slate-600 dark:text-slate-300">No contracts found.</li>}
      </ul>
      {adding && (
        <label className="flex items-start gap-2 text-sm text-slate-800 dark:text-slate-100">
          <input type="checkbox" className="mt-1" checked={shareOpen} onChange={(e) => setShareOpen(e.target.checked)} />
          <span>Also share open RFIs raised to “{account.company}” and defects assigned to “{account.company}” on the new projects</span>
        </label>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={save} className={primary}>Save contracts</button>
        <button type="button" onClick={onCancel} className={secondary}>Cancel</button>
      </div>
    </div>
  );
}

function SetupLinkBox({ company, link, onClose }: { company: string; link: SetupLink; onClose: () => void }) {
  const url = `${link.base ?? window.location.origin}${link.path}`;
  const [copied, setCopied] = useState(false);
  return (
    <div role="status" className="rounded-lg border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-900/20 p-3 space-y-2">
      <p className="text-sm text-slate-800 dark:text-slate-100">Send this link to {company} to set their password. It works once, for {link.days} days, and isn't shown again.</p>
      <input readOnly value={url} onFocus={(e) => e.target.select()} aria-label="Setup link" className={input} />
      <div className="flex gap-2">
        <button type="button" className={primary} onClick={() => navigator.clipboard?.writeText(url).then(() => setCopied(true)).catch(() => undefined)}>{copied ? "Copied" : "Copy link"}</button>
        <button type="button" className={secondary} onClick={onClose}>Done</button>
      </div>
    </div>
  );
}

// Admin > Contractors: who can sign in to the contractor portal, and which
// contracts each of them covers.
export default function AdminContractorsPage() {
  const confirm = useConfirm();
  const [accounts, setAccounts] = useState<ContractorAccount[] | null>(null);
  const [options, setOptions] = useState<ContractOption[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<{ id: string; form: "details" | "contracts" } | null>(null);
  const [link, setLink] = useState<{ id: string; link: SetupLink } | null>(null);

  useEffect(() => {
    Promise.all([getContractors(), getContractOptions()])
      .then(([a, o]) => {
        setAccounts(a);
        setOptions(o);
      })
      .catch((e) => setError(message(e)));
  }, []);

  async function run(action: () => Promise<void>) {
    setError(null);
    setNote(null);
    try {
      await action();
    } catch (e) {
      setError(message(e));
    }
  }

  return (
    <AppLayout title="Contractors">
      <div className="space-y-4 max-w-4xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="text-sm text-slate-600 dark:text-slate-300 max-w-2xl">
            Contractors sign in at <a href="/contractor" className="text-blue-700 dark:text-blue-300 underline">{window.location.host}/contractor</a>. They see payment claims on their own contracts, and only the RFIs and defects you share with them. Nothing else in the dashboard.
          </p>
          {!adding && <button type="button" onClick={() => setAdding(true)} className={primary}>+ Add contractor</button>}
        </div>
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-400">{error}</p>}
        {note && <p role="status" className="text-sm text-emerald-800 dark:text-emerald-300">{note}</p>}
        {adding && (
          <section className="card p-4">
            <DetailsForm
              onCancel={() => setAdding(false)}
              onSave={async (d) => {
                const r = await addContractor(d);
                setAccounts(r.accounts);
                setLink({ id: r.id, link: r.setup });
                setAdding(false);
                setOpen({ id: r.id, form: "contracts" });
              }}
            />
          </section>
        )}
        {accounts?.length === 0 && !adding && <p className="card p-5 text-sm text-slate-600 dark:text-slate-300">No contractors yet.</p>}
        {accounts?.map((a) => {
          const form = open?.id === a.id ? open.form : null;
          return (
            <section key={a.id} aria-label={a.company} className="card p-4 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {a.company}
                    {!a.active && <span className="ml-2 text-xs font-medium rounded-full px-2 py-0.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">Off</span>}
                    {a.isDemo && <span className="ml-2 text-xs font-medium rounded-full px-2 py-0.5 bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-200">Demo</span>}
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 break-words">
                    {a.contactName} · {a.email} · {a.lastSignInAt ? `Last signed in ${formatDate(a.lastSignInAt)}` : a.hasPassword ? "Hasn't signed in" : a.setupPending ? "Waiting for them to set a password" : "No password set; send a new link"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={secondary} onClick={() => setOpen({ id: a.id, form: "contracts" })}>Contracts</button>
                  <button type="button" className={secondary} onClick={() => setOpen({ id: a.id, form: "details" })}>Edit</button>
                  {a.active && (
                    <button type="button" className={secondary} onClick={() => run(async () => {
                      const r = await newSetupLink(a.id);
                      setAccounts(r.accounts);
                      setLink({ id: a.id, link: r.setup });
                    })}>{a.hasPassword ? "Reset password" : "New link"}</button>
                  )}
                  <button type="button" className={secondary} onClick={() => run(async () => {
                    if (a.active && !(await confirm(`Turn off ${a.company}'s account? They'll be signed out straight away. You can turn it back on.`))) return;
                    setAccounts(await setContractorActive(a.id, !a.active));
                  })}>{a.active ? "Turn off" : "Turn on"}</button>
                </div>
              </div>
              {link?.id === a.id && <SetupLinkBox company={a.company} link={link.link} onClose={() => setLink(null)} />}
              {form === "details" && (
                <DetailsForm account={a} onCancel={() => setOpen(null)} onSave={async (d) => {
                  setAccounts(await updateContractor(a.id, d));
                  setOpen(null);
                }} />
              )}
              {form === "contracts" ? (
                <ContractsForm account={a} options={options} onCancel={() => setOpen(null)} onSave={async (ids, shareOpen) => {
                  const r = await setContractorContracts(a.id, ids, shareOpen);
                  setAccounts(r.accounts);
                  setOpen(null);
                  setNote(r.shared ? `Saved. ${r.shared} open RFI${r.shared === 1 ? " or defect is" : "s and defects are"} now shared with ${a.company}.` : "Saved.");
                }} />
              ) : (
                <ul className="text-sm text-slate-700 dark:text-slate-200">
                  {a.contracts.length === 0 && <li className="text-amber-800 dark:text-amber-300">No contracts yet, so they won't see anything.</li>}
                  {a.contracts.map((c) => <li key={c.id}>{c.project.name}: {c.partyName}{c.contractNumber && ` (${c.contractNumber})`}</li>)}
                </ul>
              )}
            </section>
          );
        })}
      </div>
    </AppLayout>
  );
}
