import { readFileSync } from "node:fs";
import { expect } from "@playwright/test";

export const API = "http://localhost:4010";
export const PASSWORD = "ChangeMe123!";
// The latest What's new notes, marked as read so they don't cover the page.
const WHATS_NEW = /version: ([\d.]+)/.exec(
  readFileSync(new URL("../../frontend/src/whatsNew/whatsNew.md", import.meta.url), "utf8")
)[1];

export async function login(email, password = PASSWORD) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return (res.headers.getSetCookie()[0] ?? "").split(";")[0];
}

// call("POST", "/api/projects", {...}) → { s: status, j: body }
export function client(cookie = "") {
  return async (method, path, body) => {
    const form = body instanceof FormData;
    const res = await fetch(API + path, {
      method,
      signal: AbortSignal.timeout(15_000),
      headers: { cookie, ...(body !== undefined && !form ? { "content-type": "application/json" } : {}) },
      body: body === undefined || form ? body : JSON.stringify(body),
    });
    const text = await res.text();
    let json = text;
    try {
      json = JSON.parse(text);
    } catch {
      // not JSON
    }
    return { s: res.status, j: json, headers: res.headers };
  };
}

export const as = async (name) => client(await login(`${name}@example.com`));

export async function northvale(call) {
  return (await call("GET", "/api/projects")).j.find((p) => p.name.startsWith("Northvale")).id;
}

// A soft check with the answer in the failure message, so one problem
// doesn't hide the rest.
export function check(name, ok, got = "") {
  expect.soft(!!ok, `${name} ${typeof got === "string" ? got : JSON.stringify(got)}`.slice(0, 400)).toBe(true);
}

// A signed-in browser page. `problems` collects anything that went wrong on
// it: script errors, console errors and failed requests.
export async function open(browser, name, options = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  if (name) {
    const [key, value] = (await login(`${name}@example.com`)).split("=");
    await context.addCookies([{ name: key, value, url: "http://localhost:5174" }]);
  }
  await context.addInitScript((v) => localStorage.setItem("apd.whatsNewSeen", v), WHATS_NEW);
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  const problems = [];
  page.on("pageerror", (e) => problems.push(`${page.url()} script error: ${e}`));
  page.on("console", (m) => m.type() === "error" && problems.push(`${page.url()} console: ${m.text()}`));
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.request().method()} ${r.url()}`));
  return { context, page, problems };
}

export const settle = (page) => page.waitForLoadState("networkidle");
export const dialog = (page) => page.locator("[role=dialog]").last();
