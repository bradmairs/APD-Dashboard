import { useEffect, useRef, useState } from "react";
import { Clash, ClashChoice, setClashAsker } from "../editClash";
import { formatDate } from "../format";

function show(value: unknown): string {
  if (value === null || value === undefined || value === "") return "(empty)";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.join(", ") || "(empty)";
  if (typeof value === "object") return "(changed)";
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(text)) return formatDate(text);
  // Statuses are stored as IN_PROGRESS.
  if (/^[A-Z]+(_[A-Z]+)*$/.test(text)) return text[0] + text.slice(1).toLowerCase().replace(/_/g, " ");
  const plain = text.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  return plain.length > 200 ? `${plain.slice(0, 200)}…` : plain;
}

// "Someone else changed this while you had it open": whose version to keep.
export default function EditClashDialog() {
  const [asking, setAsking] = useState<{ clash: Clash; answer: (c: ClashChoice) => void } | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setClashAsker((clash) => new Promise((answer) => setAsking({ clash, answer })));
    return () => setClashAsker(null);
  }, []);
  useEffect(() => {
    if (asking) box.current?.focus();
  }, [asking]);

  if (!asking) return null;
  const { by, fields } = asking.clash;
  const close = (choice: ClashChoice) => {
    asking.answer(choice);
    setAsking(null);
  };
  const button = "px-4 py-2 text-sm rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700";
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center p-4 z-[70]">
      <div
        ref={box}
        tabIndex={-1}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="clash-title"
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape") close(null);
        }}
        className="bg-white dark:bg-slate-800 rounded-lg shadow-xl w-full max-w-lg max-h-[85vh] overflow-y-auto p-5 space-y-4 outline-none"
      >
        <h2 id="clash-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
          {by ?? "Someone else"} changed this while you had it open
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-300">
          You both changed {fields.length === 1 ? "the same field" : "the same fields"}. Which should be kept? Your other changes will be saved either way.
        </p>
        <dl className="space-y-3 text-sm">
          {fields.map((f) => (
            <div key={f.field} className="rounded-lg border border-slate-200 dark:border-slate-700 p-3">
              <dt className="font-medium text-slate-900 dark:text-slate-100">{f.label}</dt>
              <dd className="mt-1 grid grid-cols-2 gap-3 text-slate-700 dark:text-slate-200 break-words">
                <div className="min-w-0"><span className="block text-xs text-slate-500 dark:text-slate-400">Theirs</span>{show(f.theirs)}</div>
                <div className="min-w-0"><span className="block text-xs text-slate-500 dark:text-slate-400">Yours</span>{show(f.mine)}</div>
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" onClick={() => close(null)} className={button}>Back to the form</button>
          <button type="button" onClick={() => close("theirs")} className={button}>Keep theirs</button>
          <button type="button" onClick={() => close("mine")} className="px-4 py-2 text-sm rounded-lg bg-blue-600 text-white hover:bg-blue-700">Use mine</button>
        </div>
      </div>
    </div>
  );
}
