import { Component, ErrorInfo, ReactNode } from "react";
import { reportError } from "../errorReports";

const RELOADED_KEY = "apd.reloadedForUpdate";

// A page's code file is gone: the dashboard was updated while this tab was
// open. Reloading picks up the new version.
export function isMissingChunk(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return /dynamically imported module|importing a module script failed|unable to preload css/i.test(message);
}

// At most once a minute, so a real outage can't turn into a reload loop.
function reloadOnce(): boolean {
  try {
    const last = Number(sessionStorage.getItem(RELOADED_KEY) ?? 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()));
  } catch {
    return false;
  }
  window.location.reload();
  return true;
}

interface Props {
  // Changing this (the page's path) clears the error, so moving to another
  // page works without a reload.
  resetKey: string;
  children: ReactNode;
}

// Without this, one error while drawing a page blanks the whole app.
export default class ErrorBoundary extends Component<Props, { error: unknown }> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error: error ?? new Error("Unknown error") };
  }

  componentDidCatch(error: unknown, info: ErrorInfo) {
    if (isMissingChunk(error) && reloadOnce()) return;
    console.error("Page failed to draw", error, info.componentStack);
    reportError(error, info.componentStack);
  }

  componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    const updated = isMissingChunk(this.state.error);
    return (
      <div role="alert" className="min-h-screen flex items-center justify-center px-4 bg-slate-50 dark:bg-slate-900">
        <div className="max-w-md text-center space-y-4">
          <h1 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            {updated ? "The dashboard couldn't load this page" : "Something went wrong on this page"}
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            {updated
              ? "It may have just been updated, or the connection dropped. Reload to try again."
              : "Your saved data is safe. Reload the page, or go back to the dashboard. If it keeps happening, your administrator can see it in Admin settings."}
          </p>
          <div className="flex justify-center gap-3">
            <button
              onClick={() => window.location.reload()}
              className="rounded bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
            >
              Reload
            </button>
            <a
              href="/"
              className="rounded border border-slate-300 dark:border-slate-600 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Go to the dashboard
            </a>
          </div>
        </div>
      </div>
    );
  }
}
