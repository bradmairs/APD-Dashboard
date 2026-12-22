import { describe, expect, it } from "vitest";
import { browserName, fingerprint } from "./pageErrors";

describe("page errors", () => {
  const at = (file: string) => `TypeError\n    at x (https://dash/assets/${file}:1:234)`;
  it("counts one cause once, whichever record or version it was", () => {
    const one = fingerprint("Record cmf3a8d9x0001abcdefghijkl has no \"Weir\" 12", at("RisksPanel-CjBf4L-q.js"));
    expect(fingerprint("Record cmf9z8y7x0002mnopqrstuvwx has no \"Pump\" 7", at("RisksPanel-Ab_12cDe.js"))).toBe(one);
    expect(fingerprint("Record cmf9z8y7x0002mnopqrstuvwx has no \"Pump\" 7", at("RfisPanel-Ab_12cDe.js"))).not.toBe(one);
    expect(fingerprint("x is undefined", "")).not.toBe(one);
  });
  it("names the browser", () => {
    expect(browserName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0")).toBe("Edge 143 on Windows");
    expect(browserName("Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1")).toBe("Safari 19 on iPhone");
    expect(browserName("Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0")).toBe("Firefox 140 on Linux");
    expect(browserName("")).toBe("Unknown browser");
  });
});
