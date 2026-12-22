import { useEffect, useState } from "react";
import { ContractorChoice, getContractorChoices } from "./api";

// The contractors with a contract on this project in the contractor portal.
export function useContractorChoices(projectId: string | undefined) {
  const [choices, setChoices] = useState<ContractorChoice[]>([]);
  useEffect(() => {
    if (!projectId) return;
    let live = true;
    getContractorChoices(projectId).then((c) => live && setChoices(c)).catch(() => undefined);
    return () => {
      live = false;
    };
  }, [projectId]);
  return choices;
}

// On an RFI or defect form: whose portal it shows in. Nothing to show when
// no contractor on the project uses the portal.
export function ContractorField({ choices, value, onChange }: { choices: ContractorChoice[]; value: string; onChange: (id: string) => void }) {
  if (choices.length === 0) return null;
  return (
    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
      Show in contractor portal
      <select
        value={choices.some((c) => c.id === value) ? value : ""}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-3 py-2 text-sm font-normal"
      >
        <option value="">Not shared</option>
        {choices.filter((c) => c.active || c.id === value).map((c) => (
          <option key={c.id} value={c.id}>
            {c.company}
          </option>
        ))}
      </select>
      <span className="block mt-1 text-xs font-normal text-slate-600 dark:text-slate-400">They'll see its details and files, and can respond. Notes and comments stay private.</span>
    </label>
  );
}

export function PortalBadge({ choices, contractorId }: { choices: ContractorChoice[]; contractorId?: string | null }) {
  const who = choices.find((c) => c.id === contractorId);
  return who ? <span className="text-blue-700 dark:text-blue-300">In {who.company}'s portal</span> : null;
}
