import { describe, expect, it } from "vitest";
import { formatCurrency } from "./format";

describe("formatCurrency", () => {
  it("shows cents only when there are any", () => {
    expect(formatCurrency(950000)).toBe("$950,000");
    expect(formatCurrency("1234.5")).toBe("$1,234.50");
    expect(formatCurrency("1234.05")).toBe("$1,234.05");
    expect(formatCurrency("1234.00")).toBe("$1,234");
    expect(formatCurrency(-12.3)).toBe("-$12.30");
    expect(formatCurrency(null)).toBe("—");
  });
});
