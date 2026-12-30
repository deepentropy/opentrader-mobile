import { describe, expect, it } from "vitest";
import { isDue, updateLine } from "../update";
// @ts-expect-error a plain script, without types
import { manifest } from "../../scripts/release.mjs";

describe("the app's own updates", () => {
  const hour = 3600 * 1000;
  it("looks once a day, and again when the clock was set back", () => {
    expect(isDue(0, 1e12)).toBe(true);
    expect(isDue(1e12, 1e12 + 23 * hour)).toBe(false);
    expect(isDue(1e12, 1e12 + 24 * hour)).toBe(true);
    expect(isDue(1e12 + hour, 1e12)).toBe(true);
  });
  it("says what happens", () => {
    expect(updateLine({ kind: "available", version: "0.1.4" })).toBe("Version 0.1.4 is available.");
    expect(updateLine({ kind: "downloading", version: "0.1.4", percent: 12 })).toBe("Downloading version 0.1.4: 12 %");
  });
  it("releases what AppUpdate.kt accepts", () => {
    const m = manifest({ version: "0.1.4", versionCode: 100004, sha256: "a".repeat(64), size: 5 });
    expect(m.file).toMatch(/^[A-Za-z0-9_.-]+\.apk$/);
    expect(Object.keys(m).sort()).toEqual(["file", "sha256", "size", "version", "versionCode"]);
    expect(() => manifest({ version: "0.1.4-beta", versionCode: 1, sha256: "a".repeat(64), size: 5 })).toThrow();
  });
});
