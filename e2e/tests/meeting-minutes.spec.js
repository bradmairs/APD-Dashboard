import { expect, test } from "@playwright/test";
import { as, check, open, settle } from "./helpers.js";

// Minutes documents, made here with only what Word needs to open one.
const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc32 = (buf) => (buf.reduce((c, b) => crcTable[(c ^ b) & 255] ^ (c >>> 8), 0xffffffff) ^ 0xffffffff) >>> 0;

function zip(files) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = Buffer.from(text);
    const head = Buffer.alloc(26);
    head.writeUInt16LE(20, 0);
    head.writeUInt32LE(crc32(data), 10);
    head.writeUInt32LE(data.length, 14);
    head.writeUInt32LE(data.length, 18);
    head.writeUInt16LE(name.length, 22);
    parts.push(Buffer.from("PK\x03\x04"), head, Buffer.from(name), data);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(offset, 10);
    central.push(Buffer.from("PK\x01\x02\x14\x00"), head, tail, Buffer.from(name));
    offset += 30 + name.length + data.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.write("PK\x05\x06", "latin1");
  end.writeUInt16LE(central.length / 4, 8);
  end.writeUInt16LE(central.length / 4, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

const p = (text, style) => `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ""}<w:r><w:t>${text}</w:t></w:r></w:p>`;
const table = (...rows) => `<w:tbl>${rows.map((r) => `<w:tr>${r.map((c) => `<w:tc>${p(c)}</w:tc>`).join("")}</w:tr>`).join("")}</w:tbl>`;
const docx = (...body) =>
  zip({
    "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`,
    "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="r1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
    "word/_rels/document.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="s1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    "word/styles.xml": `<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style></w:styles>`,
    "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body.join("")}</w:body></w:document>`,
  });

const first = docx(
  p("Weir upgrade progress meeting 1", "Heading1"),
  table(["Meeting date", "Venue"], ["4 November 2026", "Site office"]),
  p("Attendees", "Heading1"),
  p("Alex Nguyen (AN), Sam Lee (SL)"),
  p("Programme", "Heading1"),
  p("Pump delivery is on track."),
  p("Decision: Night works start on Monday"),
  p("Action register", "Heading1"),
  table(
    ["ID", "Action", "Lead / responsibility", "Timing / status"],
    ["1", "Issue the site access permit", "AN", "12 Nov"],
    ["2", "Submit the revised construction programme", "SL", "18/11/2026"],
    ["3", "Book the crane for the pump lift", "SL", "TBC"]
  )
);
const second = docx(
  p("Weir upgrade progress meeting 2", "Heading1"),
  table(["Task", "Who", "When", "Status"], ["Issue the site access permit.", "Alex", "", "Done"], ["Submit revised construction programme to GVW", "Sam Lee", "2 December 2026", "Open"], ["Book the crane for the pump lift", "Sam Lee", "TBC", "Open"], ["Order the spare seals", "Sam Lee", "", "Open"])
);

const upload = (name, buffer) => {
  const form = new FormData();
  form.append("file", new Blob([buffer]), name);
  return form;
};
const items = (preview) =>
  preview.candidates.map((c) => ({
    action: c.action, owner: c.owner, dueText: c.dueText, dueDate: c.dueDate, destination: c.destination, closed: c.state === "closed",
    ...(c.state === "update" ? { update: { kind: c.existing.kind, id: c.existing.id, ...c.changes } } : {}),
  }));

test("minutes: reading, importing, then carrying actions over to the next meeting", async () => {
  const a = await as("a.nguyen");
  const me = (await a("GET", "/api/auth/me")).j;
  const id = (await a("POST", "/api/projects", { name: "Minutes API test", projectManagerId: me.id })).j.id;
  const base = `/api/projects/${id}/meeting-minutes`;

  const read = (await a("POST", `${base}/read-document`, upload("minutes.docx", first))).j;
  check("details are read", read.details?.meetingDate === "2026-11-04" && read.details.location === "Site office" && read.details.attendees === "Alex Nguyen, Sam Lee" && read.details.meetingType === "Progress Meeting", read);
  check("counts are read", read.actions === 3 && read.decisions === 1, read);
  check("other files are refused", (await a("POST", `${base}/read-document`, upload("a.txt", Buffer.from("x")))).s === 400);
  check("a broken file is refused politely", (await a("POST", `${base}/read-document`, upload("a.docx", Buffer.from("not a zip")))).s === 422);
  check("nothing was saved by reading", (await a("GET", base)).j.length === 0);

  const attach = async (meetingId, name, buffer) => {
    const form = upload(name, buffer);
    form.append("meetingMinutesId", meetingId);
    return (await a("POST", `/api/projects/${id}/attachments`, form)).j;
  };
  const m1 = (await a("POST", base, { meetingDate: "2026-11-04", title: "One" })).j;
  const file1 = await attach(m1.id, "one.docx", first);
  const one = file1.actionImport;
  check("routed", one.candidates.map((c) => `${c.destination}:${c.state}`).join() === "task:new,action:new,action:new,decision:new", one);
  check("initials become names, dates are worked out", one.candidates[1].owner === "Sam Lee" && one.candidates[0].dueDate?.startsWith("2026-11-12"), one.candidates);
  check("nothing is added yet", (await a("GET", `/api/projects/${id}/tasks`)).j.length === 0);

  const added = (await a("POST", `/api/meeting-minutes/${m1.id}/import-actions`, { fileName: "one.docx", actions: items(one) })).j;
  check("added", added.addedTasks.length === 1 && added.addedActions.length === 2 && added.addedDecisions.length === 1, added);
  const twice = (await a("POST", `/api/meeting-minutes/${m1.id}/import-actions`, { fileName: "one.docx", actions: items(one) })).j;
  check("a second submit adds nothing", twice.added.length === 0 && twice.skippedDuplicates === 4, twice);
  const again = (await a("POST", `/api/meeting-minutes/${m1.id}/read-actions`, { attachmentId: file1.id })).j;
  check("reading the file again offers nothing new", again.candidates.every((c) => c.state === "duplicate"), again);

  const m2 = (await a("POST", base, { meetingDate: "2026-11-18", title: "Two" })).j;
  const two = (await attach(m2.id, "two.docx", second)).actionImport;
  check("carried over", two.candidates.map((c) => c.state).join() === "update,update,duplicate,new", two.candidates);
  check("what changed", two.candidates[0].changes.status === "DONE" && two.candidates[1].changes.dueDate.startsWith("2026-12-02"), two.candidates);
  const result = (await a("POST", `/api/meeting-minutes/${m2.id}/import-actions`, { fileName: "two.docx", actions: items(two).filter((_, i) => i !== 2) })).j;
  check("updated", result.closed.length === 1 && result.updated.length === 1 && result.added.length === 1, result);
  const tasks = (await a("GET", `/api/projects/${id}/tasks`)).j;
  const actions = (await a("GET", `/api/projects/${id}/action-items`)).j;
  check("the task is done", tasks.length === 1 && tasks[0].status === "DONE", tasks);
  check("the action moved, still from its own meeting", actions.some((x) => x.title.startsWith("Submit the revised") && x.dueDate.startsWith("2026-12-02") && x.meetingMinutesId === m1.id), actions);

  const old = (await a("POST", `/api/meeting-minutes/${m1.id}/read-actions`, { attachmentId: file1.id })).j;
  check("the same meeting read late can't undo a later one's done task", old.candidates[0].state === "duplicate", old.candidates[0]);
  const early = (await a("POST", base, { meetingDate: "2026-10-01" })).j;
  const backfill = (await attach(early.id, "two.docx", second)).actionImport;
  check("older minutes change nothing", !backfill.candidates.some((c) => c.state === "update"), backfill.candidates);

  // Another project's items can't be changed through this one.
  const other = (await a("POST", "/api/projects", { name: "Minutes other" })).j.id;
  const m3 = (await a("POST", `/api/projects/${other}/meeting-minutes`, { meetingDate: "2026-11-20", notes: "**Actions**\n- Sam to check the valves by 1 Dec" })).j;
  const open1 = actions.find((x) => x.status === "OPEN");
  const cross = (await a("POST", `/api/meeting-minutes/${m3.id}/import-actions`, { actions: [{ action: "x y", destination: "action", update: { kind: "action", id: open1.id, status: "DONE" } }] })).j;
  check("not across projects", cross.closed.length === 0, cross);
  check("a file from another meeting is refused", (await a("POST", `/api/meeting-minutes/${m3.id}/read-actions`, { attachmentId: file1.id })).s === 404);
  const typed = (await a("POST", `/api/meeting-minutes/${m3.id}/read-actions`, {})).j;
  check("typed notes, no manager", typed.manager === null && typed.candidates.length === 1 && typed.candidates[0].owner === "Sam" && typed.candidates[0].dueDate.startsWith("2026-12-01"), typed);
  check("bad items are refused", (await a("POST", `/api/meeting-minutes/${m3.id}/import-actions`, { actions: [{ action: "" }] })).s === 400);

  for (const x of [id, other]) await a("DELETE", `/api/projects/${x}`);
});

test("minutes: a document fills in the form, and the review adds what's ticked", async ({ browser }) => {
  const a = await as("a.nguyen");
  const me = (await a("GET", "/api/auth/me")).j;
  const id = (await a("POST", "/api/projects", { name: "Minutes page test", projectManagerId: me.id })).j.id;
  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto(`http://localhost:5174/projects/${id}?section=meeting-minutes`);
  await settle(page);
  const panel = page.locator("#meeting-minutes");
  await panel.scrollIntoViewIfNeeded();
  await panel.getByRole("button", { name: "+ New Meeting" }).click();
  const form = page.getByRole("dialog");
  await expect(form.getByText("Generate from Transcript")).toHaveCount(0);
  await form.getByPlaceholder("Optional", { exact: true }).fill("Council chambers");
  await form.locator("input[type=file]").setInputFiles({ name: "one.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer: first });
  await expect(form.getByRole("status")).toContainText("Found 3 actions and 1 decision");
  await expect(form.getByPlaceholder("Optional — e.g.")).toHaveValue("Weir upgrade progress meeting 1");
  await expect(form.getByPlaceholder("Comma-separated names")).toHaveValue("Alex Nguyen, Sam Lee");
  // What was typed is kept.
  await expect(form.getByPlaceholder("Optional", { exact: true })).toHaveValue("Council chambers");
  await form.getByRole("button", { name: "Save", exact: true }).click();

  const review = page.getByRole("dialog", { name: "Check the actions from the minutes" });
  await expect(review.getByRole("button", { name: "Add 4" })).toBeVisible();
  await review.getByLabel('Include "Book the crane for the pump lift"').uncheck();
  await review.getByRole("button", { name: 'Edit "Submit the revised construction programme"' }).click();
  await review.getByLabel("Owner", { exact: true }).fill("Jo Wilson");
  await review.getByRole("button", { name: "Add 3" }).click();
  await expect(panel.getByText(`Added 1 task for ${me.name}, 1 action for others and 1 decision.`)).toBeVisible();
  const actions = (await a("GET", `/api/projects/${id}/action-items`)).j;
  check("the corrected owner was saved", actions.some((x) => x.ownerName === "Jo Wilson"), actions);

  await expect(panel.getByText("2 open actions")).toBeVisible();
  await panel.getByRole("button", { name: /Weir upgrade progress meeting 1/ }).click();
  await panel.getByLabel("Done: Issue the site access permit").click();
  await expect(panel.getByText("1 open action", { exact: true })).toBeVisible();
  check("no page problems", problems.length === 0, problems);
  await context.close();
  await a("DELETE", `/api/projects/${id}`);
});

test("minutes: a scanned document is read and fills in the form", async ({ browser }) => {
  const a = await as("a.nguyen");
  const id = (await a("POST", "/api/projects", { name: "Scanned minutes test" })).j.id;
  const { context, page, problems } = await open(browser, "a.nguyen");
  await page.goto(`http://localhost:5174/projects/${id}?section=meeting-minutes`);
  await settle(page);
  await page.locator("#meeting-minutes").getByRole("button", { name: "+ New Meeting" }).click();
  const form = page.getByRole("dialog");
  await form.locator("input[type=file]").setInputFiles(new URL("../fixtures/scanned-minutes.pdf", import.meta.url).pathname);
  await expect(form.getByRole("status")).toContainText("Found 2 actions", { timeout: 60_000 });
  await expect(form.getByPlaceholder("Optional — e.g.")).toHaveValue("Western Rising Main design review");
  await expect(form.getByPlaceholder("Comma-separated names")).toHaveValue("Alex Turner, Sam Lee, Jo Wilson");
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Check the actions from the minutes" })).toBeVisible();
  check("no page problems", problems.length === 0, problems);
  await context.close();
  await a("DELETE", `/api/projects/${id}`);
});
