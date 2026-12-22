import { handle } from "../api";

export interface BackupState {
  lastSuccess: string | null;
  lastError: { at: string; message: string } | null;
  running: boolean;
  backups: { name: string; at: string; size: number }[];
}

export const getBackups = () => fetch("/api/admin/settings/backups").then((r) => handle<BackupState>(r));
export const backUpNow = () => fetch("/api/admin/settings/backups", { method: "POST" }).then((r) => handle<BackupState>(r));

// Worth telling an admin about: the last one failed, or none for two days.
export const needsAttention = (s: BackupState) =>
  !!s.lastError || (!!s.lastSuccess && Date.now() - new Date(s.lastSuccess).getTime() > 2 * 86_400_000);
