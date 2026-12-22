import { test } from "@playwright/test";
import { as, check, northvale } from "./helpers.js";

// Every register: add, read back, change, delete and restore a record, and
// send it values that can't be right. Nothing may answer with a server error.
const REGISTERS = [
  "tasks", "milestones", "cashflow", "site-visits", "variations", "risks", "action-items", "stakeholders",
  "permits", "lessons-learned", "sqe", "eot-claims", "delays", "checklist-items", "defects", "payment-claims",
  "insurance-warranties", "rfis", "documents", "community-enquiries", "subcontractors", "contracts",
  "meeting-minutes", "correspondence", "training-records", "performance-reviews", "toolbox-talks",
  "environmental-monitoring", "safety-inspections", "tender-packages",
];
const SERVER_SET = /^(id|createdAt|updatedAt|projectId|project|isDemo|sortOrder|.*ById|.*ByName|photos|_count|submissions)$/;
const BAD = {
  huge: "99999999999999999999", object: { a: 1 }, list: [1], long: "x".repeat(20_000), nul: "a\u0000b",
  notADate: "not-a-date", farDate: "99999-01-01", year202: "0202-01-01", number: 12345, empty: "", bool: true,
};

for (const register of REGISTERS) {
  test(register, async () => {
    const call = await as("a.nguyen");
    const project = await northvale(call);
    const list = `/api/projects/${project}/${register}`;
    const rows = await call("GET", list);
    check("list", rows.s === 200 && rows.j.length > 0, rows.s);
    const body = Object.fromEntries(Object.entries(rows.j[0]).filter(([k]) => !SERVER_SET.test(k)));
    if (register === "cashflow") body.month = "2031-05-01T00:00:00.000Z";

    const made = await call("POST", list, body);
    check("create", made.s === 201 || made.s === 200, made);
    for (const k in body) check(`${k} saved`, JSON.stringify(made.j[k]) === JSON.stringify(body[k]), made.j[k]);
    const item = `/api/${register}/${made.j.id}`;
    const changed = await call("PUT", item, body);
    check("update", changed.s === 200, changed);

    for (const field in body) {
      for (const [kind, value] of Object.entries(BAD)) {
        const r = await call("PUT", item, { [field]: value });
        check(`${field} = ${kind}`, r.s < 500, r);
        if (r.s < 300) await call("PUT", item, body);
      }
    }

    check("delete", (await call("DELETE", item)).s < 300);
    check("gone", (await call("PUT", item, body)).s === 404);

    check("restore", (await call("POST", `/api/recycle-bin/${made.j.id}/restore`)).s === 200);
    const back = (await call("GET", list)).j.find((r) => r.id === made.j.id);
    for (const k in body) check(`${k} restored`, JSON.stringify(back?.[k]) === JSON.stringify(body[k]), back?.[k]);
    await call("DELETE", item);
  });
}
