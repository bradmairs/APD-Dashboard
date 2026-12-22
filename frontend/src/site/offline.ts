// Keeps a copy of the Site mode page on the phone, so it opens without signal
// (see public/sw.js). Browsers only allow this over HTTPS.
export const canOpenOffline = () => window.isSecureContext && "serviceWorker" in navigator && "caches" in window;

export async function keepForOffline(): Promise<boolean> {
  if (!canOpenOffline()) return false;
  try {
    await navigator.serviceWorker.register("/sw.js", { scope: "/site" });
    const cache = await caches.open("apd-site");
    const page = await fetch("/site", { cache: "no-cache" });
    if (!page.ok) return false;
    const html = await page.clone().text();
    // Everything this page has loaded, and what its HTML asks for.
    const wanted = new Set(
      [...performance.getEntriesByType("resource").map((r) => r.name), ...[...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1])]
        .map((u) => new URL(u, window.location.origin))
        .filter((u) => u.origin === window.location.origin && u.pathname.startsWith("/assets/"))
        .map((u) => u.pathname)
    );
    const have = new Set((await cache.keys()).map((r) => new URL(r.url).pathname));
    await Promise.all([...wanted].filter((p) => !have.has(p)).map((p) => cache.add(p)));
    // The page last, once everything it needs is there.
    await cache.put("/site", page);
    await Promise.all([...have].filter((p) => p !== "/site" && !wanted.has(p)).map((p) => cache.delete(p)));
    return true;
  } catch {
    return false;
  }
}
