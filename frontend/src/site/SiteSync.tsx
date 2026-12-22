import { useEffect } from "react";
import { useAuth } from "../auth/AuthContext";
import { anythingWaiting } from "./store";

// Sends what Site mode has waiting whenever the dashboard is open with
// signal, not only on the Site mode page.
export default function SiteSync() {
  const userId = useAuth().user?.id;
  useEffect(() => {
    if (!userId) return;
    const go = () => {
      if (document.visibilityState !== "visible" || !anythingWaiting()) return;
      import("./sync").then((m) => m.sync(userId)).catch(() => undefined);
    };
    go();
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", go);
    // Signal can come back without either of those saying so.
    const timer = window.setInterval(go, 60_000);
    return () => {
      window.removeEventListener("online", go);
      document.removeEventListener("visibilitychange", go);
      window.clearInterval(timer);
    };
  }, [userId]);
  return null;
}
