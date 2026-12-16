import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../auth/AuthContext";
import { DEMO_CHANGED_EVENT, getDemoStatus } from "./demoApi";

const DISMISS_KEY = "apd.demoBannerDismissed";

// A slim notice across the top while demo data is on, so example projects
// are never mistaken for real ones. Admins get a link to turn it off.
export default function DemoBanner() {
  const { user } = useAuth();
  const [status, setStatus] = useState<{ on: boolean; projects: number } | null>(null);
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === "1";
    } catch {
      return false;
    }
  });

  useEffect(() => {
    let live = true;
    getDemoStatus().then((s) => live && setStatus(s));
    const refresh = () => getDemoStatus(true).then((s) => live && setStatus(s));
    window.addEventListener(DEMO_CHANGED_EVENT, refresh);
    return () => {
      live = false;
      window.removeEventListener(DEMO_CHANGED_EVENT, refresh);
    };
  }, []);

  if (!status?.on || dismissed) return null;
  return (
    <div role="status" className="bg-amber-50 text-amber-900 border-b border-amber-200 dark:bg-amber-500/10 dark:text-amber-200 dark:border-amber-500/30 text-sm">
      <div className="px-4 sm:px-6 lg:px-8 py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <span>
          <strong>Demo data is showing:</strong> {status.projects} example project{status.projects === 1 ? "" : "s"}, marked <span className="font-semibold">Demo</span>.
        </span>
        {user?.role === "ADMIN" && (
          <Link to="/admin/settings" className="underline font-medium">
            Turn it off in Admin settings
          </Link>
        )}
        <button
          type="button"
          onClick={() => {
            setDismissed(true);
            try {
              sessionStorage.setItem(DISMISS_KEY, "1");
            } catch {
              // fine
            }
          }}
          className="ml-auto text-amber-900/80 dark:text-amber-200/80 hover:underline"
        >
          Hide for now
        </button>
      </div>
    </div>
  );
}

export function DemoBadge({ className = "" }: { className?: string }) {
  return (
    <span
      title="Demo data: removed when an admin turns demo data off"
      className={`inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide bg-amber-100 text-amber-900 ring-1 ring-inset ring-amber-300 dark:bg-amber-500/15 dark:text-amber-200 dark:ring-amber-500/40 align-middle ${className}`}
    >
      Demo
    </span>
  );
}
