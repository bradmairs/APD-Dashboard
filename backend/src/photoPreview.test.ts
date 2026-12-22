import { mkdtempSync, rmSync, statSync, writeFileSync } from "fs";
import os from "os";
import path from "path";
import sharp from "sharp";
import { afterAll, describe, expect, it, vi } from "vitest";
import { isPreview, photoPreview, previewPath } from "./photoPreview";

const dir = mkdtempSync(path.join(os.tmpdir(), "preview-"));
afterAll(() => rmSync(dir, { recursive: true }));

describe("photo previews", () => {
  it("makes a small copy, the right way up, once", async () => {
    // Taken in portrait: stored sideways, with a note to turn it.
    const photo = path.join(dir, "a.jpg");
    await sharp({ create: { width: 4000, height: 3000, channels: 3, background: "#5a7" , noise: { type: "gaussian", mean: 120, sigma: 40 } } })
      .withMetadata({ orientation: 6 }).jpeg().toFile(photo);
    const [one, two] = await Promise.all([photoPreview(photo), photoPreview(photo)]);
    expect(one).toBe(previewPath(photo));
    expect(two).toBe(one);
    const { width, height } = await sharp(one!).metadata();
    expect([width, height]).toEqual([480, 640]);
    expect(statSync(one!).size).toBeLessThan(statSync(photo).size / 10);
    const made = statSync(one!).mtimeMs;
    await photoPreview(photo);
    expect(statSync(one!).mtimeMs).toBe(made);
    expect(isPreview(one!)).toBe(true);
    expect(isPreview(photo)).toBe(false);
  });

  it("leaves small pictures their size, and says when it can't make one", async () => {
    const small = path.join(dir, "b.png");
    await sharp({ create: { width: 100, height: 50, channels: 3, background: "red" } }).png().toFile(small);
    expect((await sharp((await photoPreview(small))!).metadata()).width).toBe(100);
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const damaged = path.join(dir, "c.jpg");
    writeFileSync(damaged, "not a photo");
    expect(await photoPreview(damaged)).toBe(null);
    // Several bad ones don't use up the turns.
    expect((await photoPreview(small))).toBe(previewPath(small));
  });
});
