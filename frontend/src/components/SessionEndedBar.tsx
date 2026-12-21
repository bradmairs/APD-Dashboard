import { useEffect, useState } from "react";
import { useAuth } from "../auth/AuthContext";
import { onSessionEnded } from "../sessionWatch";

// Shown over the page when the sign-in has run out. The page is left as it
// is, so anything typed into an open form isn't lost: sign in again in a new
// tab, come back and save.
export default function SessionEndedBar() {
  const { user, refreshUser } = useAuth();
  const [ended, setEnded] = useState(false);

  useEffect(() => onSessionEnded(setEnded), []);

  // Back from signing in on another tab: check again.
  useEffect(() => {
    if (!ended) return;
    const check = () => void refreshUser().catch(() => undefined);
    window.addEventListener("focus", check);
    return () => window.removeEventListener("focus", check);
  });

  if (!ended || !user) return null;
  return (
    <div role="alert" className="fixed top-3 inset-x-0 z-[100] flex justify-center px-4 pointer-events-none print:hidden">
      <div className="pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-slate-900 text-white shadow-lg px-4 py-3 text-sm max-w-xl">
        <span className="flex-1 min-w-[14rem]">
          You've been signed out. Sign in again in a new tab, then come back here. Anything you've typed is still on this page.
        </span>
        <a
          href="/login"
          target="_blank"
          rel="noreferrer"
          className="shrink-0 rounded bg-white px-3 py-1.5 font-medium text-slate-900 hover:bg-slate-100"
        >
          Sign in
        </a>
      </div>
    </div>
  );
}
