import { expect, test } from "@playwright/test";
import { as, check, open, settle } from "./helpers.js";

const task = (uid, name, finish, extra = "") => `<Task><UID>${uid}</UID><Name>${name}</Name><WBS>1.${uid}</WBS><OutlineLevel>2</OutlineLevel>
  <Start>2027-03-01T08:00:00</Start><Finish>${finish}T17:00:00</Finish><Active>1</Active>${extra}</Task>`;
const programme = (...tasks) => ({
  name: "programme.xml",
  mimeType: "text/xml",
  buffer: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?><Project xmlns="http://schemas.microsoft.com/project"><Tasks>${tasks.join("")}</Tasks></Project>`),
});
const MILESTONE = "<Milestone>1</Milestone>";

test("a new project starts from a template, or a copy of another", async ({ browser }) => {
  const a = await as("a.nguyen");
  check("an empty template is refused", (await a("POST", "/api/task-templates", { name: "Nothing", items: [] })).s === 400);
  const template = (
    await a("POST", "/api/task-templates", {
      name: "Setup test", items: [{ title: "Book the kick-off", dueOffsetDays: 7 }], milestones: ["Design complete", "Handover"],
      checklist: [{ phase: "COMMISSIONING", title: "Pump test" }, { phase: "HANDOVER", title: "As-built drawings" }, { phase: "OTHER", title: "Ignored" }],
    })
  ).j;
  check("only real checklists are kept", template.checklist.length === 2, template);

  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto("http://localhost:5174/");
  await settle(page);
  const add = async (name, from, more) => {
    await page.getByRole("button", { name: /New Project/ }).first().click();
    const form = page.getByRole("dialog");
    await form.locator("input").first().fill(name);
    await form.getByLabel("Start from").selectOption({ label: from });
    await more(form);
    await form.getByRole("button", { name: "Save Project" }).click();
    await expect(form).toBeHidden();
    return (await a("GET", "/api/projects")).j.find((p) => p.name === name).id;
  };
  const parts = async (id) => ({
    milestones: (await a("GET", `/api/projects/${id}/milestones`)).j,
    tasks: (await a("GET", `/api/projects/${id}/tasks`)).j,
    checklist: (await a("GET", `/api/projects/${id}/checklist-items`)).j,
  });

  const first = await add("Setup test one", "Setup test", async (form) => {
    await expect(form.getByText("Adds 1 task, 2 milestones, 2 checklist items.")).toBeVisible();
    await form.getByRole("button", { name: "Pick a date" }).first().click();
    await page.getByRole("button", { name: "Today" }).click();
  });
  const start = (await a("GET", `/api/projects/${first}`)).j.startDate;
  const after = (days, from = start) => new Date(Date.parse(from) + days * 86400_000).toISOString().slice(0, 10);
  const one = await parts(first);
  check("template milestones", one.milestones.map((m) => m.taskActivity).join() === "Design complete,Handover", one.milestones);
  check("template task, due from the start", one.tasks.length === 1 && one.tasks[0].dueDate.startsWith(after(7)), one.tasks);
  check("template checklists", one.checklist.map((c) => c.title).sort().join() === "As-built drawings,Pump test", one.checklist);

  await a("PUT", `/api/milestones/${one.milestones[0].id}`, { originalCompletion: after(28), percentComplete: 100, actualCompletion: after(29) });
  await a("PUT", `/api/tasks/${one.tasks[0].id}`, { status: "DONE" });
  await a("PUT", `/api/checklist-items/${one.checklist[0].id}`, { status: "COMPLETE" });
  const second = (await a("POST", "/api/projects", { name: "Setup test two", startDate: `${after(10)}T00:00:00.000Z`, copyFrom: { projectId: first } })).j.id;
  const two = await parts(second);
  check("copied dates move with the start", two.milestones[0].originalCompletion?.startsWith(after(38)) && two.tasks[0].dueDate?.startsWith(after(17)), two);
  check("copied as not done", two.milestones[0].percentComplete === 0 && !two.milestones[0].actualCompletion && two.tasks[0].status === "TODO" && two.checklist.length === 2 && two.checklist.every((c) => c.status === "NOT_STARTED"), two);
  check("the first is untouched", (await parts(first)).milestones[0].percentComplete === 100);

  const some = await add("Setup test three", "Setup test one", async (form) => {
    await form.getByLabel("milestones").uncheck();
    await form.getByLabel("checklists").uncheck();
  });
  const three = await parts(some);
  check("only what was asked for, without dates", three.milestones.length === 0 && three.checklist.length === 0 && three.tasks.length === 1 && three.tasks[0].dueDate === null, three);
  check("a missing template makes no project", (await a("POST", "/api/projects", { name: "Setup test four", templateId: "gone" })).s === 400 && !(await a("GET", "/api/projects")).j.some((p) => p.name === "Setup test four"));

  check("no page problems", problems.length === 0, problems);
  await context.close();
  for (const id of [first, second, some]) await a("DELETE", `/api/projects/${id}`);
  await a("DELETE", `/api/task-templates/${template.id}`);
});

test("a Microsoft Project programme fills in milestones, then updates them", async ({ browser }) => {
  const a = await as("a.nguyen");
  const id = (await a("POST", "/api/projects", { name: "Programme test" })).j.id;
  await a("POST", `/api/projects/${id}/milestones`, { taskActivity: "Tender awarded", originalCompletion: "2027-01-15" });
  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto(`http://localhost:5174/projects/${id}?tab=schedule&section=milestones`);
  await settle(page);
  const load = async (file) => {
    await page.getByRole("button", { name: "Import programme" }).click();
    const form = page.getByRole("dialog", { name: "Import a programme" });
    await form.getByLabel("Programme file").setInputFiles(file);
    return form;
  };

  let form = await load({ name: "programme.mpp", mimeType: "application/octet-stream", buffer: Buffer.from([0xd0, 0xcf, 0x11, 0xe0]) });
  await expect(form.getByRole("alert")).toContainText("Save As");
  await form.getByLabel("Programme file").setInputFiles(
    programme(task(1, "Tender awarded", "2027-02-05", MILESTONE), task(2, "Pour slab", "2027-03-20"), task(3, "Practical completion", "2027-06-30", MILESTONE), task(4, "Site clean-up", "2027-07-10", MILESTONE))
  );
  await expect(form.getByText("Pour slab")).toHaveCount(0);
  await form.getByLabel('Include "Site clean-up"').uncheck();
  await form.getByRole("button", { name: "Import 2" }).click();
  await expect(page.getByText("1 milestone added and 1 updated from the programme.")).toBeVisible();
  const list = async () => (await a("GET", `/api/projects/${id}/milestones`)).j;
  let [award, pc, ...rest] = await list();
  check("updated, keeping the original date", award.originalCompletion.startsWith("2027-01-15") && award.forecastedCompletion.startsWith("2027-02-05") && rest.length === 0, award);
  check("added", pc.taskActivity === "Practical completion" && pc.originalCompletion.startsWith("2027-06-30"), pc);

  // The next month's programme: one renamed and later, one finished.
  form = await load(programme(task(1, "Tender awarded", "2027-02-05", `${MILESTONE}<PercentComplete>100</PercentComplete><ActualFinish>2027-02-04T17:00:00</ActualFinish>`), task(3, "Practical completion (Stage 1)", "2027-07-15", MILESTONE)));
  await form.getByRole("button", { name: "Import 2" }).click();
  await expect(page.getByText("2 updated from the programme.")).toBeVisible();
  [award, pc, ...rest] = await list();
  check("updated in place", rest.length === 0 && award.percentComplete === 100 && award.actualCompletion.startsWith("2027-02-04"), award);
  check("found again by its number", pc.taskActivity === "Practical completion (Stage 1)" && pc.forecastedCompletion.startsWith("2027-07-15") && pc.originalCompletion.startsWith("2027-06-30"), pc);

  const other = (await a("POST", "/api/projects", { name: "Programme other" })).j.id;
  check("another project's milestone can't be changed", (await a("POST", `/api/projects/${other}/milestones/import`, { rows: [{ id: award.id, programmeUid: "x" }] })).s === 409);
  check("nothing to import", (await a("POST", `/api/projects/${other}/milestones/import`, { rows: [] })).s === 400);
  check("a bad date is refused", (await a("POST", `/api/projects/${other}/milestones/import`, { rows: [{ taskActivity: "x", startDate: "0202-01-01" }] })).s === 400);
  const viewer = await as("k.fraser");
  check("viewers can't import", (await viewer("POST", `/api/projects/${other}/milestones/import`, { rows: [{ taskActivity: "x" }] })).s === 403);

  check("no page problems", problems.length === 0, problems);
  await context.close();
  for (const x of [id, other]) await a("DELETE", `/api/projects/${x}`);
});
