import { describe, expect, it } from "vitest";
import {
  assertSupportedDecimals,
  bpsToPercent,
  calcPlatformFee,
  calcSellerNet,
  clampBps,
  fromMinorUnits,
  toMinorUnits,
} from "@/config/pricing";

describe("pricing", () => {
  it("clamps basis points to a valid range", () => {
    expect(clampBps(-10)).toBe(0);
    expect(clampBps(2000)).toBe(2000);
    expect(clampBps(999999)).toBe(10000);
    expect(clampBps(Number.NaN)).toBe(0);
  });

  it("computes platform fee and seller net", () => {
    expect(calcPlatformFee(10000, 2000)).toBe(2000);
    expect(calcSellerNet(10000, 2000)).toBe(8000);
    expect(calcPlatformFee(999, 2000)).toBe(200);
    expect(calcSellerNet(999, 2000)).toBe(799);
  });

  it("converts between major and minor units", () => {
    expect(toMinorUnits(12.5, 2)).toBe(1250);
    expect(fromMinorUnits(1250, 2)).toBe(12.5);
    expect(toMinorUnits(1200, 0)).toBe(1200);
    expect(fromMinorUnits(1200, 0)).toBe(1200);
  });

  it("only allows zero or two decimal currencies", () => {
    expect(() => assertSupportedDecimals(0)).not.toThrow();
    expect(() => assertSupportedDecimals(2)).not.toThrow();
    expect(() => assertSupportedDecimals(3)).toThrow();
  });

  it("formats basis points as a percent", () => {
    expect(bpsToPercent(2000)).toBe("20");
    expect(bpsToPercent(1250)).toBe("12.50");
  });
});
