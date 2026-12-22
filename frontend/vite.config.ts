import { defineConfig, Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";

// The app version shown on the dashboard comes from package.json at build
// time (the frontend image only builds from ./frontend, so the repo-root
// VERSION file isn't visible to it). See src/version.ts for the X.YY format.
const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));

// The page's code is several files, and the browser would only find out it
// needs the later ones after running the first. This adds a line to
// index.html that fetches the font and the opened page's files at the same
// time as the first one, which takes a round trip or two off a phone's load.
const PAGES: [path: string, module: string][] = [
  ["^/$", "/pages/DashboardPage.tsx"],
  ["^/projects/[^/]+/?$", "/pages/ProjectDetailPage.tsx"],
  ["^/site/?$", "/site/SitePage.tsx"],
];
function preloadPage(): Plugin {
  return {
    name: "preload-page",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(_html, { bundle }) {
        const files = Object.values(bundle ?? {});
        const chunks = files.filter((f) => f.type === "chunk");
        const byName = new Map(chunks.map((c) => [c.fileName, c]));
        const entry = chunks.find((c) => c.isEntry);
        const withImports = (name: string, seen = new Set<string>()): Set<string> => {
          if (seen.has(name) || !byName.has(name)) return seen;
          seen.add(name);
          byName.get(name)!.imports.forEach((i) => withImports(i, seen));
          return seen;
        };
        const already = withImports(entry?.fileName ?? "");
        const pages = PAGES.map(([path, module]) => {
          const page = chunks.find((c) => c.moduleIds.some((id) => id.endsWith(module)));
          if (!page) throw new Error(`preload-page: no file for ${module}`);
          return [path, [...withImports(page.fileName)].filter((f) => !already.has(f)).map((f) => `/${f}`)];
        });
        const font = files.find((f) => /inter-latin-wght-normal.*\.woff2$/.test(f.fileName));
        return [
          ...(font ? [{ tag: "link", attrs: { rel: "preload", as: "font", type: "font/woff2", href: `/${font.fileName}`, crossorigin: true }, injectTo: "head-prepend" as const }] : []),
          {
            tag: "script",
            injectTo: "head" as const,
            children: `for(const [p,f] of ${JSON.stringify(pages)})if(new RegExp(p).test(location.pathname))for(const h of f)document.head.append(Object.assign(document.createElement("link"),{rel:"modulepreload",href:h}))`,
          },
        ];
      },
    },
  };
}

export default defineConfig({
  plugins: [react(), preloadPage()],
  build: {
    rollupOptions: {
      output: {
        // Small pieces used all over the app go in one file rather than
        // dozens of tiny ones, each its own request on a slow connection.
        manualChunks(id, { getModuleInfo }) {
          if (!id.includes("/src/") || /[Pp]df|\.css|\/(App|main|AppLayout)\.tsx|\/site\//.test(id)) return;
          const info = getModuleInfo(id);
          if (info && info.dynamicImporters.length === 0 && info.importers.length >= 3 && (info.code ?? "").length < 16_000) return "shared";
        },
      },
    },
  },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": process.env.API_URL ?? "http://localhost:4000",
    },
  },
});
