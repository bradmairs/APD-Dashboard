import { Link } from "react-router";
import { Permit, Slim } from "../types";
import { formatDate } from "../format";
import { isPermitExpired, isPermitExpiringSoon } from "../permitMeta";
import EmptyState from "./EmptyState";

interface Props {
  permits: Slim<Permit>[];
  limit?: number;
}

export default function ExpiringPermitsPanel({ permits, limit = 8 }: Props) {
  const flagged = permits.filter(
    (p) => isPermitExpired(p) || isPermitExpiringSoon(p)
  );
  const sorted = [...flagged].sort(
    (a, b) => new Date(a.expiryDate!).getTime() - new Date(b.expiryDate!).getTime()
  );
  const topItems = sorted.slice(0, limit);

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-4">
      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Permits Expiring Soon
        </h2>
        {flagged.length > 0 && (
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {flagged.length} portfolio-wide
          </span>
        )}
      </div>

      {topItems.length === 0 ? (
        <EmptyState icon="shield" text="No permits expiring soon across the portfolio." />
      ) : (
        <ul className="divide-y divide-slate-100 dark:divide-slate-700">
          {topItems.map((permit) => {
            const expired = isPermitExpired(permit);
            return (
              <li key={permit.id} className="py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">
                      {permit.title}
                    </span>
                    {permit.project && (
                      <Link
                        to={`/projects/${permit.project.id}?tab=budget&section=permits`}
                        className="text-xs text-blue-600 dark:text-blue-400 hover:underline mt-0.5 block"
                      >
                        {permit.project.name}
                      </Link>
                    )}
                  </div>
                  <span
                    className={`text-xs shrink-0 font-medium ${
                      expired
                        ? "text-red-600 dark:text-red-400"
                        : "text-amber-600 dark:text-amber-400"
                    }`}
                  >
                    {expired ? "Expired " : "Expires "}
                    {formatDate(permit.expiryDate)}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
