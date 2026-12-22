import { expect, it } from "vitest";
import { expired } from "./backup";

const name = (d: string) => `apd-${d}-011500.dump`;

it("keeps 30 days of backups, then the first of each month for a year", () => {
  const now = new Date("2026-12-22T01:15:00Z");
  const kept = ["2026-12-21", "2026-11-23", "2026-10-01", "2026-01-01"].map(name);
  const gone = ["2026-11-02", "2026-10-02", "2025-06-01"].map(name);
  const other = ["2026-11-01"].map(name); // first of its month
  expect(expired([...kept, ...gone, ...other, "notes.txt"], now).sort()).toEqual(gone.sort());
});
