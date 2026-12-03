import { useEffect, useMemo, useState } from "react";
import { formatCurrency } from "../format";

// GVW's "Procurement requirements scale with contract value" quick
// reference chart (30/11/2026), as data: which requirements apply in each
// contract value band. Pick a tender package or type a value to highlight
// its band and list what it needs.

export interface ProcurementBand {
  id: string;
  label: string;
  // Lower bound, exclusive except for the first band ($75k is "from").
  min: number;
  color: string;
}

export const PROCUREMENT_BANDS: ProcurementBand[] = [
  { id: "75k", label: "$75k–$1M", min: 75_000, color: "#5f8f96" },
  { id: "1m", label: ">$1M", min: 1_000_000, color: "#43aaa0" },
  { id: "5m", label: ">$5M", min: 5_000_000, color: "#2f9c93" },
  { id: "10m", label: ">$10M", min: 10_000_000, color: "#128a8a" },
  { id: "20m", label: ">$20M", min: 20_000_000, color: "#0f6b77" },
  { id: "40m", label: ">$40M", min: 40_000_000, color: "#0b4d57" },
];

// Requirement -> the bands it applies in (by band id), from the chart.
export const PROCUREMENT_REQUIREMENTS: { name: string; bands: string[] }[] = [
  { name: "Procurement Plan", bands: ["75k", "1m", "5m"] },
  { name: "Procurement Strategy", bands: ["10m", "20m", "40m"] },
  { name: "Min 3 Responses", bands: ["75k"] },
  { name: "Select or Open Tender", bands: ["1m", "5m", "10m"] },
  { name: "Open Tender", bands: ["20m", "40m"] },
  { name: "Probity Plan", bands: ["10m", "20m", "40m"] },
  { name: "Contract Performance Plan", bands: ["10m", "20m", "40m"] },
  { name: "Industrial Relations Plan", bands: ["20m", "40m"] },
  { name: "Social Procurement Plan", bands: ["10m", "20m", "40m"] },
  { name: "Local Jobs First", bands: ["1m", "5m", "10m", "20m", "40m"] },
  { name: "ICN Registration", bands: ["1m", "5m", "10m", "20m", "40m"] },
  { name: "Local Industry Development Plan", bands: ["1m", "5m", "10m", "20m", "40m"] },
  { name: "Major Projects Skills Guarantee", bands: ["10m", "20m", "40m"] },
  { name: "Building Equity Policy", bands: ["20m", "40m"] },
  { name: "Social Procurement Binding Targets", bands: ["40m"] },
  { name: "Mandatory Reporting", bands: ["40m"] },
];

// The band a contract value falls in; null below $75k (not on the chart).
export function bandFor(value: number): ProcurementBand | null {
  if (!Number.isFinite(value) || value < PROCUREMENT_BANDS[0].min) return null;
  let band = PROCUREMENT_BANDS[0];
  for (const b of PROCUREMENT_BANDS.slice(1)) if (value > b.min) band = b;
  return band;
}

export function requirementsFor(value: number): string[] {
  const band = bandFor(value);
  return band ? PROCUREMENT_REQUIREMENTS.filter((r) => r.bands.includes(band.id)).map((r) => r.name) : [];
}

export interface ValueOption {
  label: string;
  value: number;
}

export default function ProcurementRequirements({ options }: { options: ValueOption[] }) {
  const [value, setValue] = useState<string>("");
  // Start on the largest known value (usually the main tender).
  useEffect(() => {
    if (value === "" && options.length) {
      setValue(String(Math.max(...options.map((o) => o.value))));
    }
    // Only fill it once, when the options first arrive.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [options.length]);

  const n = Number(value.replace(/[$,\s]/g, ""));
  const band = value.trim() ? bandFor(n) : null;
  const required = useMemo(() => (band ? requirementsFor(n) : []), [band, n]);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Procurement Requirements</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            What GVW's procurement process needs at each contract value (quick reference chart, 30/11/2026).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {options.map((o) => (
            <button
              key={`${o.label}-${o.value}`}
              type="button"
              onClick={() => setValue(String(o.value))}
              className={`rounded-full border px-2.5 py-1 text-xs ${
                Number(value) === o.value
                  ? "border-teal-700 bg-teal-700 text-white"
                  : "border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-300"
              }`}
              title={formatCurrency(o.value)}
            >
              {o.label}
            </button>
          ))}
          <label className="flex items-center gap-1 text-sm">
            <span className="text-xs text-slate-500 dark:text-slate-400">Contract value $</span>
            <input
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder="e.g. 2500000"
              aria-label="Contract value"
              className="w-36 rounded border border-slate-300 dark:border-slate-600 dark:bg-slate-700 dark:text-slate-100 px-2 py-1 text-sm"
            />
          </label>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-separate border-spacing-[2px] text-xs">
          <thead>
            <tr>
              <th className="text-left font-semibold text-slate-800 dark:text-slate-200 pr-2">Requirement</th>
              {PROCUREMENT_BANDS.map((b) => (
                <th
                  key={b.id}
                  className={`py-1.5 text-white font-semibold rounded-sm ${band && band.id !== b.id ? "opacity-40" : ""}`}
                  style={{ background: b.color, outline: band?.id === b.id ? "2px solid #0f172a" : undefined }}
                >
                  {b.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {PROCUREMENT_REQUIREMENTS.map((r, i) => (
              <tr key={r.name}>
                <td
                  className={`pr-2 py-1 font-semibold whitespace-nowrap ${
                    band && r.bands.includes(band.id) ? "text-slate-900 dark:text-white" : "text-slate-700 dark:text-slate-300"
                  }`}
                >
                  {r.name}
                </td>
                {PROCUREMENT_BANDS.map((b) => {
                  const on = r.bands.includes(b.id);
                  const dim = band && band.id !== b.id;
                  const empty =
                    band?.id === b.id
                      ? "bg-teal-50 dark:bg-teal-900/30"
                      : i % 2
                        ? "bg-slate-200/70 dark:bg-slate-700/70"
                        : "bg-slate-100 dark:bg-slate-700/40";
                  return (
                    <td
                      key={b.id}
                      className={`h-6 text-center rounded-sm ${on ? "" : empty} ${dim && on ? "opacity-40" : ""}`}
                      style={on ? { background: b.color } : undefined}
                      aria-label={on ? `${r.name} required for ${b.label}` : undefined}
                    >
                      {on && <span className="inline-block h-2.5 w-2.5 rounded-full bg-white" />}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {value.trim() && (
        <div className="rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/40 p-3 text-sm">
          {!Number.isFinite(n) ? (
            <span className="text-slate-600 dark:text-slate-300">Enter a dollar value.</span>
          ) : !band ? (
            <span className="text-slate-600 dark:text-slate-300">
              {formatCurrency(n)} is under $75,000, below the chart — follow GVW's procurement policy for low-value
              purchases.
            </span>
          ) : (
            <>
              <div className="font-medium text-slate-900 dark:text-slate-100 mb-1">
                {formatCurrency(n)} is in the {band.label} band — {required.length} requirements:
              </div>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-0.5 text-slate-700 dark:text-slate-300">
                {required.map((r) => (
                  <li key={r} className="flex items-center gap-2">
                    <span className="inline-block h-2 w-2 rounded-full" style={{ background: band.color }} />
                    {r}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
