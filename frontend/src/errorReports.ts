import { APP_VERSION } from "./version";

// Tells the server about errors on a page, for Admin settings → Page errors.
// Sending one never gets in the way: if it can't be sent, it's dropped.

const MOST_PER_VISIT = 10;
const sent = new Set<string>();

// Not faults in the dashboard: no connection, signed out, a page replaced by
// an update, the browser's own notices, and other people's extensions.
export function worthReporting(message: string, stack: string): boolean {
  if (!message || /^Script error\.?$/i.test(message)) return false;
  if (/failed to fetch|networkerror|load failed|network connection|timed? ?out|aborted/i.test(message)) return false;
  if (/dynamically imported module|importing a module script failed|unable to preload css/i.test(message)) return false;
  if (/ResizeObserver loop|not authenticated|expired session|sign in again/i.test(message)) return false;
  return !/(chrome|moz|safari-web|ms-browser)-extension:\/\//i.test(stack);
}

export function reportError(error: unknown, componentStack?: string | null) {
  const message = error instanceof Error ? error.message || error.name : typeof error === "string" ? error : "";
  const stack = error instanceof Error ? (error.stack ?? "") : "";
  if (!worthReporting(message, stack) || sent.has(message) || sent.size >= MOST_PER_VISIT) return;
  // Pages opened from a link have no staff sign-in, and the link is private.
  const { pathname, search } = window.location;
  if (/^\/(share|contractor)\b/.test(pathname)) return;
  sent.add(message);
  fetch("/api/page-errors", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, detail: [stack, componentStack && `Drawing:${componentStack}`].filter(Boolean).join("\n\n"), page: pathname + search, appVersion: APP_VERSION }),
    keepalive: true,
  }).catch(() => undefined);
}

export function watchErrors() {
  window.addEventListener("error", (e) => reportError(e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e) => reportError(e.reason));
}
