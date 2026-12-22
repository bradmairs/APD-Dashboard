import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { findReading, startReading, waitForReading } from "./minutesFiles";
import { readMinutes } from "./minutesReader";

// Made-up minutes, printed and scanned: a picture of the page, slightly tilted.
const scan = readFileSync(path.join(__dirname, "../../e2e/fixtures/scanned-minutes.pdf"));

describe("Scanned minutes", () => {
  it("are read by recognising the words, then kept for the next time", async () => {
    const reading = await startReading({ buffer: scan }, "scan.pdf");
    // Not finished straight away: how far it is.
    expect(await waitForReading(reading, 1)).toMatchObject({ reading: reading.key });
    expect(findReading(reading.key)).toBe(reading);

    const { details, actions } = readMinutes(await reading.html, "scan.pdf");
    expect(details).toMatchObject({
      title: "Western Rising Main design review",
      meetingDate: "2026-11-04",
      location: "Meeting Room 2",
      attendees: "Alex Turner, Sam Lee, Jo Wilson",
      nextMeetingDate: "2026-11-18",
    });
    expect(actions.map((a) => [a.owner, a.due])).toEqual([
      ["SL", "12 Nov"],
      ["AT/JW", "Next meeting"],
    ]);
    expect(reading).toMatchObject({ page: 1, pages: 1 });

    expect(await startReading({ buffer: scan }, "again.pdf")).toBe(reading);
    expect(await waitForReading(reading, 1)).toHaveProperty("html");
  }, 90_000);

  it("say so when the file can't be read", async () => {
    const reading = await startReading({ buffer: Buffer.from("not a pdf") }, "broken.pdf");
    await expect(waitForReading(reading)).rejects.toThrow();
  });
});
