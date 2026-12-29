import { describe, expect, it } from "vitest";
import { barTimeZone, cleanBars, volumeColor } from "../chart/bars";

const bar = (time: number, close = 1) => ({ time, open: close, high: close, low: close, close, volume: 10 });

describe("cleanBars", () => {
  it("keeps whole bars in time order, the later one of two at the same time", () => {
    const rows = [bar(10), bar(20, 2), bar(20, 3), bar(15), { ...bar(30), close: null }, { ...bar(40), time: null }, bar(50)];
    expect(cleanBars(rows).map((b) => [b.time, b.close])).toEqual([[10, 1], [20, 3], [50, 1]]);
  });

  it("reads a missing volume as none", () => {
    expect(cleanBars([{ time: 1, open: 1, high: 1, low: 1, close: 1 }])[0].volume).toBe(0);
  });
});

describe("barTimeZone", () => {
  it("reads an intraday bar in the chart's zone", () => {
    expect(barTimeZone("Europe/Paris", true, 1_700_000_000, "America/New_York")).toBe("Europe/Paris");
  });
  it("reads a daily bar where it was stamped: midnight UTC, else its exchange's midnight", () => {
    expect(barTimeZone("Europe/Paris", false, 86400 * 19000, "America/New_York")).toBe("UTC");
    expect(barTimeZone("Europe/Paris", false, 86400 * 19000 + 4 * 3600, "America/New_York")).toBe("America/New_York");
  });
});

describe("volumeColor", () => {
  it("makes a colour half see-through", () => {
    expect(volumeColor("#089981")).toBe("#08998180");
    expect(volumeColor("#abc")).toBe("#aabbcc80");
    expect(volumeColor("rgb(8, 153, 129)")).toBe("rgba(8, 153, 129, 0.5)");
    expect(volumeColor("rgba(8, 153, 129, 1)")).toBe("rgba(8, 153, 129, 0.5)");
    expect(volumeColor("teal")).toBe("teal");
  });
});
