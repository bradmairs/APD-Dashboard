// Notices when the server says the sign-in has ended (a 401 from anything
// but the sign-in calls themselves, which also answer 401 to a wrong
// password), so SessionEndedBar can offer to sign in again.

type Listener = (ended: boolean) => void;
const listeners = new Set<Listener>();
let ended = false;

function set(value: boolean) {
  if (ended === value) return;
  ended = value;
  listeners.forEach((l) => l(value));
}

export function onSessionEnded(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// What a response says about the session: true = ended, false = working,
// null = nothing either way.
export function sessionSignal(url: string, status: number): boolean | null {
  const path = url.replace(/^https?:\/\/[^/]+/, "");
  if (!path.startsWith("/api/") || path.startsWith("/api/share/") || path.startsWith("/api/contractor/")) return null;
  if (path.startsWith("/api/auth/")) return path === "/api/auth/me" && status === 200 ? false : null;
  if (status === 401) return true;
  return status < 400 ? false : null;
}

export function watchSession() {
  const realFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const res = await realFetch(input, init);
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const signal = sessionSignal(url, res.status);
    if (signal !== null) set(signal);
    return res;
  };
}
