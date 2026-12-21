import { ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "./AuthContext";

export default function AdminRoute({ children }: { children: ReactNode }) {
  const { user, loading, loggedOut } = useAuth();
  const { pathname, search } = useLocation();

  if (loading) {
    return (
      <div className="text-center text-slate-500 dark:text-slate-400 py-12">
        Loading…
      </div>
    );
  }

  if (!user) {
    // Come back here after signing in (a link from an email, say), unless
    // they chose to log out.
    const from = loggedOut ? "/" : pathname + search;
    return <Navigate to="/login" state={{ from }} replace />;
  }

  if (user.role !== "ADMIN") {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}
