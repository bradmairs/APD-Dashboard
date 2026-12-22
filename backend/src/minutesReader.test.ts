import { describe, expect, it } from "vitest";
import { extractActionRows, fullOwner, parseActionLine, parseTables, readMinutes, typedHtml } from "./minutesReader";
import { ownerMatches } from "./minutesActions";
import { pdfToHtml } from "./minutesPdf";

// Minutes come in every layout, so each of these is a differently
// laid-out made-up document.
const table = (...rows: string[][]) =>
  `<table>${rows.map((r) => `<tr>${r.map((c) => `<td><p>${c}</p></td>`).join("")}</tr>`).join("")}</table>`;
const rowsOf = (html: string) => extractActionRows(html).map((r) => [r.action, r.owner, r.due, r.status]);

describe("action tables", () => {
  it("finds the table by its headers, whatever they're called and in any order", () => {
    const layouts: [string[], string[]][] = [
      [["No.", "Action", "Owner", "Due", "Status"], ["1", "Issue the RFI", "Sam Lee", "5 Nov 2026", "Open"]],
      [["Item", "Responsible", "Action Required", "By When", "Progress"], ["1.1", "Sam Lee", "Issue the RFI", "5 Nov 2026", "Open"]],
      [["Status", "Task", "Assigned To", "Target Date"], ["Open", "Issue the RFI", "Sam Lee", "5 Nov 2026"]],
      [["#", "ACTION ITEMS", "WHO", "WHEN", "STATUS"], ["1", "Issue the RFI", "Sam Lee", "5 Nov 2026", "Open"]],
      [["Ref", "Description", "Action by", "Due date (DD/MM)", "Status"], ["A1", "Issue the RFI", "Sam Lee", "5 Nov 2026", "Open"]],
      [["Agreed Actions", "Person Responsible", "Deadline", "Open/Closed"], ["Issue the RFI", "Sam Lee", "5 Nov 2026", "Open"]],
    ];
    for (const [header, row] of layouts) {
      expect(rowsOf(table(header, row)), header.join()).toEqual([["Issue the RFI", "Sam Lee", "5 Nov 2026", "Open"]]);
    }
  });

  it("reads who and when from one column", () => {
    expect(rowsOf(table(["Action", "Who / When"], ["Issue the RFI", "Sam Lee – 5 Nov"], ["Book the crane", "Alex, next meeting"]))).toEqual([
      ["Issue the RFI", "Sam Lee", "5 Nov", ""],
      ["Book the crane", "Alex", "next meeting", ""],
    ]);
  });

  it("reads a discussion table whose Action column only says who", () => {
    const html = table(
      ["Item", "Discussion", "Action"],
      ["1", "Programme is two weeks behind.", ""],
      ["2", "Sam to issue the revised programme.", "SL"],
      ["3", "Confirm the shutdown date with Operations.", "AT / SL"]
    );
    expect(rowsOf(html)).toEqual([
      ["Sam to issue the revised programme.", "SL", "", ""],
      ["Confirm the shutdown date with Operations.", "AT / SL", "", ""],
    ]);
    expect(readMinutes(html).details.notes).toContain("- Programme is two weeks behind.");
  });

  it("fills in merged cells, and skips repeated headers, headings and blank rows", () => {
    const html = `<table><tr><td>Action</td><td>Owner</td><td>Due</td></tr>
      <tr><td colspan="3">Safety</td></tr>
      <tr><td>Update the traffic plan</td><td rowspan="2">Sam Lee</td><td>5/11/26</td></tr>
      <tr><td>Brief the crew</td><td></td></tr>
      <tr><td>Action</td><td>Owner</td><td>Due</td></tr>
      <tr><td></td><td></td><td></td></tr><tr><td>Nil</td><td></td><td></td></tr></table>`;
    expect(rowsOf(html)).toEqual([
      ["Update the traffic plan", "Sam Lee", "5/11/26", ""],
      ["Brief the crew", "Sam Lee", "", ""],
    ]);
  });

  it("puts decisions and information in a typed register where they belong", () => {
    const doc = readMinutes(table(
      ["Type", "Description", "Owner", "Due"],
      ["A", "Issue the RFI", "Sam", "5 Nov"], ["D", "Use option B for the switchboard", "", ""], ["Info", "Rain expected", "", ""]
    ));
    expect(doc.actions.map((a) => a.action)).toEqual(["Issue the RFI"]);
    expect(doc.decisions).toEqual(["Use option B for the switchboard"]);
  });

  it("ignores other tables", () => {
    for (const html of [table(["Name", "Role"], ["Sam", "PM"]), table(["Risk", "Rating", "Owner"], ["Flooding", "High", "Sam"]), table(["Item", "Cost"], ["Pump", "$5"])]) {
      expect(extractActionRows(html)).toEqual([]);
    }
  });

  it("does not mix a nested table's rows into the outer table", () => {
    expect(parseTables(`<table><tr><td>a<table><tr><td>x</td></tr></table></td><td>b</td></tr></table>`)).toEqual([[["x"]], [["ax", "b"]]]);
  });
});

describe("actions written as lines", () => {
  const context = { meetingDate: new Date("2026-11-04") };
  it("reads who and when out of the usual ways of writing one", () => {
    const expected: [string, string, string, string][] = [
      ["Sam to issue the RFI by 12 November", "Issue the RFI", "Sam", "12 November"],
      ["1. Sam Lee to issue the RFI.", "Issue the RFI.", "Sam Lee", ""],
      ["ACTION: Sam and Alex to issue the RFI by Friday.", "Issue the RFI", "Sam and Alex", "Friday"],
      ["Action (SL): Issue the RFI", "Issue the RFI", "SL", ""],
      ["Action 3 – Issue the RFI – Sam Lee – 12/11/2026", "Issue the RFI", "Sam Lee", "12/11/2026"],
      ["Issue the RFI (Sam Lee, due 12 Nov 2026)", "Issue the RFI", "Sam Lee", "12 Nov 2026"],
      ["Issue the RFI [SL]", "Issue the RFI", "SL", ""],
      ["Sam Lee: issue the RFI before the next meeting", "Issue the RFI", "Sam Lee", "next meeting"],
      ["The Contractor shall issue the RFI", "Issue the RFI", "Contractor", ""],
      ["Issue the RFI (see drawing C-101)", "Issue the RFI (see drawing C-101)", "", ""],
      ["Continue to monitor the site", "Continue to monitor the site", "", ""],
      ["Stand by the generator", "Stand by the generator", "", ""],
    ];
    for (const [line, action, owner, due] of expected) {
      expect(parseActionLine(line, context), line).toEqual({ action, owner, due, status: "" });
    }
  });
});

describe("whole documents", () => {
  it("reads a formal Word layout", () => {
    const doc = readMinutes(`
      <h1>Minutes: Northside Pump Station Progress Meeting No. 4</h1>
      ${table(["Date", "Wednesday 4 November 2026, 10:00am", "Venue", "Site office"], ["Project", "Northside", "Next Meeting", "18/11/2026"])}
      <h2>Attendees</h2>${table(["Name", "Initials", "Organisation"], ["Alex Turner", "AT", "Example Water"], ["Sam Lee", "SL", "Example Civil"])}
      <h2>Apologies</h2><p>Jo Wilson</p>
      <h2>1. Safety</h2><p>No incidents this month.</p>
      <h2>2. Programme</h2><ul><li>Pump delivery is on track.</li></ul><p>Decision: Night works will start on Monday.</p>
      <h2>Action register</h2>${table(["No", "Action", "Owner", "Due", "Status"], ["1", "Issue the RFI", "SL", "next meeting", "Open"])}`);
    expect(doc.details).toEqual({
      title: "Northside Pump Station Progress Meeting No. 4",
      meetingDate: "2026-11-04",
      meetingType: "Progress Meeting",
      location: "Site office",
      attendees: "Alex Turner, Sam Lee",
      nextMeetingDate: "2026-11-18",
      summary: "Discussed: Safety, Programme.",
      notes: "**Safety**\nNo incidents this month.\n\n**Programme**\n- Pump delivery is on track.",
    });
    expect(doc.actions).toEqual([{ action: "Issue the RFI", owner: "SL", due: "next meeting", status: "Open" }]);
    expect(doc.decisions).toEqual(["Night works will start on Monday."]);
    expect(fullOwner("SL", doc.people)).toBe("Sam Lee");
    expect(fullOwner("Alex / SL", doc.people)).toBe("Alex Turner / Sam Lee");
  });

  it("reads a letterhead layout with tabbed details and initials in the Action column", () => {
    const doc = readMinutes(`<p><strong>EXAMPLE WATER</strong></p><p><strong>MINUTES OF MEETING</strong></p>
      <p>Subject:\tRising main design review</p><p>Date:\t4 November 2026</p><p>Time:\t10:00am</p><p>Venue:\tRoom 2</p>
      <p>Present:\tAlex Turner (AT), Sam Lee (SL)</p><p>Apologies:\tKim Park</p>
      ${table(["Item", "Discussion", "Action", "By when"], ["1", "Model results presented.", "SL", "12 Nov"], ["2", "Budget reviewed, no change.", "Note", ""], ["3", "Title search is outstanding.", "AT", ""])}
      <p>Next meeting: Wednesday 18 November, 10am</p>`);
    expect(doc.details).toMatchObject({
      title: "Rising main design review", meetingDate: "2026-11-04", meetingType: "Design Review", location: "Room 2",
      attendees: "Alex Turner, Sam Lee", nextMeetingDate: "2026-11-18",
    });
    expect(doc.details.notes).toBe("- Model results presented.\n- Budget reviewed, no change.\n- Title search is outstanding.");
    expect(doc.actions.map((a) => [a.action, a.owner, a.due])).toEqual([["Model results presented.", "SL", "12 Nov"], ["Title search is outstanding.", "AT", ""]]);
  });

  it("reads labels above their values, a grid of names and two-part headers", () => {
    const doc = readMinutes(`<p>MEETING MINUTES</p><p>WTP04 | Filter upgrade | Proposed options</p>
      ${table(["<strong>Project / reference</strong>", "Meeting date", "Time / duration", "Meeting format"], ["12345-001", "15 December 2026", "Started 02:28 UTC; 30 min", "Microsoft Teams"])}
      <h1>Meeting details</h1>${table(["Chair / facilitator", "Purpose"], ["Alex Turner", "Agree how to choose between the options."])}
      <h1>Attendees identified in transcript</h1>${table(["Name", "Name", "Name"], ["Alex Turner", "Sam Lee", "Jo Wilson"], ["Kim Park", "", ""])}
      <p>Attendance is based on the recording, not the invitee list. Roles are omitted.</p>
      <h1>1. Background</h1><ul><li>The filters are due for renewal.</li></ul>
      <h1>Action register</h1>${table(
        ["ID", "Action", "Lead / responsibility", "Timing / status"],
        ["A01", "Define the inspection scope.", "Alex Turner / Kim Park with the design team", "Next step; scope to confirm"],
        ["A02", "Get an updated fee.", "Design team (Sam Lee / Kim Park to coordinate)", "Closed"]
      )}
      <h1>Hold points / decisions outstanding</h1><ul><li>HP01 Confirm the budget first.</li></ul>`);
    expect(doc.details).toEqual({
      title: "WTP04 | Filter upgrade | Proposed options",
      meetingDate: "2026-12-15",
      meetingType: null,
      location: "Microsoft Teams",
      attendees: "Alex Turner, Sam Lee, Jo Wilson, Kim Park",
      nextMeetingDate: null,
      summary: "Agree how to choose between the options.\n\nDiscussed: Background, Hold points / decisions outstanding.",
      notes: "**Background**\n- The filters are due for renewal.\n\n**Hold points / decisions outstanding**\n- HP01 Confirm the budget first.",
    });
    expect(doc.decisions).toEqual([]); // still to be made
    expect(doc.actions.map((a) => [a.action, a.owner, a.status])).toEqual([
      ["Define the inspection scope.", "Alex Turner / Kim Park with the design team", "Next step; scope to confirm"],
      ["Get an updated fee.", "Design team (Sam Lee / Kim Park to coordinate)", "Closed"],
    ]);
    expect(ownerMatches(doc.actions[0].owner, ["Alex Turner"])).toBe(true);
    expect(ownerMatches(doc.actions[1].owner, ["Alex Turner"])).toBe(false);
  });

  it("reads a details table with action words in it, and keeps details that have no field", () => {
    const doc = readMinutes(
      `<p><strong>MEETING MINUTES</strong></p><p>Hill Road Tank<br />Roof inspection planning</p>
       ${table(["Date", "26 October 2026", "Duration", "37 min"], ["Location", "Microsoft Teams", "Prepared by", "Sam Lee"], ["Planned works", "10-12 November 2026", "Chair", "Sam Lee"], ["Project", "Tank roofs", "Status", "Minutes / Actions"])}
       <h1>1. Attendees</h1>${table(["Name", "Role"], ["Sam Lee", "Project Manager"], ["Kim (surname not stated)", "Contractor"])}
       <p><strong>Not attending / unavailable: </strong>Alex and Jo were noted as away. Other names were not confirmed.</p>
       <h1>2. Access</h1><ul><li>Ladder is locked.</li></ul>
       <h1>3. Actions</h1>${table(["No.", "Action", "Owner", "Due", "Status"], ["1", "Unlock the ladder", "Sam Lee", "Before works start", "Open"])}
       <h1>4. Next steps</h1><ul><li>Sam to get the ladder unlocked.</li><li>Kim to send the photos by 30 October</li></ul><p>Owners are to close their actions before the works.</p>`
    );
    expect(doc.details).toEqual({
      title: "Hill Road Tank: Roof inspection planning",
      meetingDate: "2026-10-26",
      meetingType: null,
      location: "Microsoft Teams",
      attendees: "Sam Lee, Kim",
      nextMeetingDate: null,
      summary: "Discussed: Access.",
      notes: "**Planned works:** 10-12 November 2026\n\n**Access**\n- Ladder is locked.\n\n**Next steps**\n- Sam to get the ladder unlocked.\nOwners are to close their actions before the works.",
    });
    // "Next steps" after the register repeats it, unless it says who and when.
    expect(doc.actions).toEqual([
      { action: "Unlock the ladder", owner: "Sam Lee", due: "Before works start", status: "Open" },
      { action: "Send the photos", owner: "Kim", due: "30 October", status: "" },
    ]);
  });

  it("reads a plain typed layout with bold headings and no tables", () => {
    const doc = readMinutes(`
      <p><strong>Design workshop: chlorine dosing</strong></p>
      <p>Date: 4/11/26</p><p>Location: Teams</p><p>Present: Alex Turner (PM), Sam Lee (Designer)</p>
      <p><strong>Purpose</strong></p><p>Agree the dosing layout.</p>
      <p><strong>Discussion</strong></p><p>Sam presented two layouts.</p>
      <p><strong>Decisions</strong></p><ul><li>Go ahead with layout 2</li></ul>
      <p><strong>Next steps</strong></p><ul><li>Sam to update the drawings by 12 Nov</li><li>Book the HAZOP</li></ul>
      <p>Thanks everyone for coming along.</p>
      <p>Next meeting: 25 November</p>`);
    expect(doc.details).toMatchObject({
      title: "Design workshop: chlorine dosing",
      meetingDate: "2026-11-04",
      meetingType: "Design Workshop",
      location: "Teams",
      attendees: "Alex Turner, Sam Lee",
      nextMeetingDate: "2026-11-25",
      summary: "Agree the dosing layout.",
      notes: "Sam presented two layouts.",
    });
    expect(doc.decisions).toEqual(["Go ahead with layout 2"]);
    expect(doc.actions.map((a) => [a.action, a.owner, a.due])).toEqual([["Update the drawings", "Sam", "12 Nov"], ["Book the HAZOP", "", ""]]);
  });

  it("finds flagged lines inside the discussion and in table cells", () => {
    const doc = readMinutes(`<h1>Site meeting</h1><p>Rain delayed the pour. </p><p>ACTION: Sam to rebook the pump truck</p>
      ${table(["1", "Crane pad is ready.\n"], ["2", "ACTION – Alex to approve the lift plan"])}`);
    expect(doc.actions.map((a) => [a.action, a.owner])).toEqual([["Rebook the pump truck", "Sam"], ["Approve the lift plan", "Alex"]]);
  });

  it("leaves blank what the document doesn't say, and doesn't guess at sentences", () => {
    const doc = readMinutes(`<p>Sam will look at the pump. It was agreed to wait.</p><p>Alex to be on leave next week, he said.</p>`);
    expect(doc.actions).toEqual([]);
    expect(doc.decisions).toEqual([]);
    expect(doc.details).toMatchObject({ title: null, meetingDate: null, meetingType: null, location: null, attendees: null, nextMeetingDate: null, summary: null });
    expect(doc.details.notes).toContain("Sam will look at the pump.");
    expect(readMinutes("").details.notes).toBeNull();
  });

  it("takes the date from the file name when the document has none", () => {
    expect(readMinutes("<h1>PCG</h1>", "2026-11-04 PCG minutes.docx").details).toMatchObject({ meetingDate: "2026-11-04", meetingType: "Project Control Group (PCG)" });
  });

  it("reads notes typed into the dashboard", () => {
    const doc = readMinutes(typedHtml("Talked about pumps.\n**Actions**\n- Sam to order pumps <2>\n- Alex: check the valves"));
    expect(doc.actions.map((a) => [a.action, a.owner])).toEqual([["Order pumps <2>", "Sam"], ["Check the valves", "Alex"]]);
  });
});

// A PDF: text at positions (in bold when asked), and lines, page by page.
type PdfText = [x: number, y: number, text: string, size?: number, bold?: boolean];
type PdfLine = [number, number, number, number];
function pdf(...pages: [PdfText[], PdfLine[]][]): Uint8Array {
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, i) => `${5 + i * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>",
  ];
  pages.forEach(([texts, lines], i) => {
    const content = [
      ...lines.map(([a, b, c, d]) => `${a} ${b} m ${c} ${d} l S`),
      ...texts.map(([x, y, t, size, bold]) => `BT /F${bold ? 2 : 1} ${size ?? 10} Tf ${x} ${y} Td (${t.replace(/[()\\]/g, "\\$&")}) Tj ET`),
    ].join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Contents ${6 + i * 2} 0 R /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> >>`,
      `<< /Length ${content.length} >>\nstream\n${content}\nendstream`
    );
  });
  let out = "%PDF-1.4\n";
  const at = objects.map((o, i) => {
    const start = out.length;
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
    return start;
  });
  const xref = out.length;
  out += `xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}trailer << /Size ${at.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return new Uint8Array(Buffer.from(out, "latin1"));
}

describe("PDF minutes", () => {
  const text: PdfText[] = [
    [50, 760, "Site meeting 12", 18],
    [50, 730, "Date: 4 November 2026"],
    [55, 700, "Action"], [305, 700, "Owner"], [405, 700, "Due"],
    [55, 680, "Issue the revised programme to the"], [305, 680, "Sam Lee"], [405, 680, "12 Nov 2026"],
    [55, 668, "steering group"],
    [55, 648, "Book the crane"], [305, 648, "Alex Turner"], [405, 648, "TBC"],
  ];
  const across: PdfLine[] = [712, 694, 662, 642].map((y) => [50, y, 500, y]);
  const down: PdfLine[] = [50, 300, 400, 500].map((x) => [x, 712, x, 642]);
  const expected = [
    ["Issue the revised programme to the steering group", "Sam Lee", "12 Nov 2026", ""],
    ["Book the crane", "Alex Turner", "TBC", ""],
  ];

  it("rebuilds a table from its borders", async () => {
    const html = await pdfToHtml(pdf([text, [...across, ...down]]));
    expect(rowsOf(html)).toEqual(expected);
    expect(readMinutes(html).details).toMatchObject({ title: "Site meeting 12", meetingDate: "2026-11-04", meetingType: "Site Meeting" });
  });
  it("rebuilds a table where some rows have no lines between the columns", async () => {
    const some: PdfLine[] = [[50, 712, 50, 642], [500, 712, 500, 642], [300, 662, 300, 642], [400, 662, 400, 642]];
    expect(rowsOf(await pdfToHtml(pdf([text, [...across, ...some]])))).toEqual(expected);
  });
  it("rebuilds a table ruled only across", async () => {
    expect(rowsOf(await pdfToHtml(pdf([text, across])))).toEqual(expected);
  });
  it("joins a row cut by the page break, under a header printed again", async () => {
    const box = (ys: number[]): PdfLine[] => [
      ...ys.map((y): PdfLine => [50, y, 500, y]),
      ...[50, 80, 300, 400, 500].map((x): PdfLine => [x, ys[0], x, ys[ys.length - 1]]),
    ];
    const header = (y: number): PdfText[] => [[55, y, "No."], [85, y, "Action"], [305, y, "Owner"], [405, y, "Due"]];
    const html = await pdfToHtml(
      pdf(
        [[...header(100), [55, 80, "1"], [85, 80, "Confirm the ramp, gate access,"], [305, 80, "Sam Lee"], [405, 80, "5 Nov 2026"]], box([112, 94, 70])],
        [[...header(740), [85, 720, "and a pin location"], [55, 700, "2"], [85, 700, "Book the crane"], [305, 700, "Jo Park"], [405, 700, "TBC"]], box([752, 734, 712, 694])]
      )
    );
    expect(rowsOf(html)).toEqual([
      ["Confirm the ramp, gate access, and a pin location", "Sam Lee", "5 Nov 2026", ""],
      ["Book the crane", "Jo Park", "TBC", ""],
    ]);
  });
  it("sees bold lines as headings", async () => {
    const doc = readMinutes(
      await pdfToHtml(
        pdf([
          [
            [50, 760, "Tank inspection", 18], [50, 740, "Roof and ladder", 18], [50, 710, "Date: 4 November 2026"],
            [50, 690, "3. Discussion", 10, true], [50, 670, "3.1 Access", 10, true], [50, 650, "The ladder is locked and the key is held at the depot, so it has to be collected before each visit to site."],
            [50, 630, "3.2 Programme", 10, true], [50, 610, "Works start in March."],
          ],
          [],
        ])
      )
    );
    expect(doc.details).toMatchObject({
      title: "Tank inspection: Roof and ladder",
      notes: "**Access**\nThe ladder is locked and the key is held at the depot, so it has to be collected before each visit to site.\n\n**Programme**\nWorks start in March.",
    });
  });
});
