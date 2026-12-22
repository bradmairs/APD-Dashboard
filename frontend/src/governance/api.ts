import { saveEdit } from "../editClash";
import { useCallback, useEffect, useState } from "react";
import { GovernanceMeta, PortfolioRow, ProjectGovernance } from "./types";

const BASE = "/api/governance";

async function handle<T>(res: Response): Promise<T> {
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error ?? `Request failed (${res.status})`);
  return body as T;
}
const send = <T,>(method: string, path: string, data?: unknown) =>
  fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: data === undefined ? undefined : JSON.stringify(data),
  }).then((r) => handle<T>(r));

let metaPromise: Promise<GovernanceMeta> | null = null;
export function getMeta(): Promise<GovernanceMeta> {
  metaPromise ??= fetch(`${BASE}/meta`).then((r) => handle<GovernanceMeta>(r)).catch((e) => {
    metaPromise = null;
    throw e;
  });
  return metaPromise;
}
export const getPortfolio = () => fetch(`${BASE}/portfolio`).then((r) => handle<PortfolioRow[]>(r));
export const getProjectGovernance = (id: string) => fetch(`${BASE}/projects/${id}`).then((r) => handle<ProjectGovernance>(r));
export const saveSizing = (id: string, data: unknown) => send("PUT", `/projects/${id}/sizing`, data);
export const saveAssessment = (id: string, gateway: number, data: unknown) => send("PUT", `/projects/${id}/gateways/${gateway}`, data);
export const saveDocument = (id: string, key: string, data: unknown) => send("PUT", `/projects/${id}/documents/${key}`, data);
export const saveAuditCheck = (id: string, key: string, data: { status: string | null; note?: string }) =>
  send("PUT", `/projects/${id}/audit-checks/${encodeURIComponent(key)}`, data);

export type RegisterPath = "benefits" | "quality" | "land";
export const createRegisterItem = (projectId: string, path: RegisterPath, data: unknown) => send("POST", `/projects/${projectId}/${path}`, data);
export const updateRegisterItem = (path: RegisterPath, id: string, data: object, was: object) => saveEdit(`${BASE}/${path}/${id}`, data, was);
export const deleteRegisterItem = (path: RegisterPath, id: string) => send("DELETE", `/${path}/${id}`);

// One shared copy of a project's gateway and audit data, so the panels on
// a project page (quality plan, land issues, gateways, audit) load it once
// and all refresh after any of them saves.
const cache = new Map<string, ProjectGovernance>();
const listeners = new Map<string, Set<() => void>>();
const inflight = new Map<string, Promise<ProjectGovernance>>();

export function refreshGovernance(projectId: string): Promise<ProjectGovernance> {
  const p = getProjectGovernance(projectId).then((d) => {
    cache.set(projectId, d);
    listeners.get(projectId)?.forEach((fn) => fn());
    return d;
  });
  inflight.set(projectId, p);
  p.finally(() => inflight.get(projectId) === p && inflight.delete(projectId)).catch(() => {});
  return p;
}

export function useGovernance(projectId: string | undefined) {
  const [, force] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [meta, setMeta] = useState<GovernanceMeta | null>(null);
  useEffect(() => {
    getMeta().then(setMeta).catch((e) => setError(e.message));
  }, []);
  useEffect(() => {
    if (!projectId) return;
    const fn = () => force((n) => n + 1);
    if (!listeners.has(projectId)) listeners.set(projectId, new Set());
    listeners.get(projectId)!.add(fn);
    if (!inflight.has(projectId)) refreshGovernance(projectId).catch((e) => setError(e.message));
    return () => {
      listeners.get(projectId)?.delete(fn);
    };
  }, [projectId]);
  const reload = useCallback(() => (projectId ? refreshGovernance(projectId) : Promise.resolve(null)), [projectId]);
  return { data: projectId ? cache.get(projectId) ?? null : null, meta, error, reload };
}
