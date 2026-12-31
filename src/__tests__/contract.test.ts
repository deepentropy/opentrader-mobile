/*
 * The desktop app's modules in the build call its commands and listen to its events (src/bindings.ts). The phone
 * serves the ones the build needs; the others are a data plugin's, answered as on a desktop without one.
 *
 * This test reads the files of the build and fails when one names a command or an event that is neither: the nightly
 * build moves the desktop app's code forward, and a command it starts to call must be served here (src-tauri) or
 * answered (NONE_ON_THE_PHONE) before a build with it goes out.
 */
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
// @ts-expect-error a build script, without types
import { root, runtimeFiles } from "../../scripts/graph.mjs";
import { NONE_ON_THE_PHONE } from "../bindings";

/** A data plugin's events: no plugin runs on the phone, so nothing sends them and listening is harmless. */
const PLUGIN_EVENTS = ["pluginTicks", "pluginTrade", "pluginsChanged", "pluginScriptsChanged", "pluginEventsChanged"];

const generated = readFileSync(join(root, "src/bindings.gen.ts"), "utf8");
const block = (name: string): Set<string> => {
  const start = generated.indexOf(`export const ${name} = {`);
  const end = generated.indexOf("\n};", start);
  return new Set([...generated.slice(start, end).matchAll(/^\t(\w+): /gm)].map((m) => m[1]));
};
const served = { commands: block("commands"), events: block("events") };

async function named(): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  for (const file of (await runtimeFiles()) as string[]) {
    if (!/\.tsx?$/.test(file) || file.endsWith("bindings.gen.ts")) continue;
    const text = readFileSync(join(root, file), "utf8");
    // Another `events` of a file without the bindings is its own.
    if (!/["'](?:\.\.?\/)+bindings["']/.test(text)) continue;
    for (const m of text.matchAll(/\b(commands|events)\.(\w+)/g)) {
      const key = `${m[1]}.${m[2]}`;
      out.set(key, [...(out.get(key) ?? []), file]);
    }
  }
  return out;
}

describe("the commands and events the build names", () => {
  it("has a served list to check against", () => {
    expect(served.commands.size).toBeGreaterThan(20);
    expect(served.events.size).toBeGreaterThan(5);
  });

  it("are served by the phone, or answered as without a data plugin", async () => {
    const missing: string[] = [];
    for (const [key, files] of await named()) {
      const [kind, name] = key.split(".") as ["commands" | "events", string];
      if (served[kind].has(name)) continue;
      if (kind === "commands" ? name in NONE_ON_THE_PHONE : PLUGIN_EVENTS.includes(name)) continue;
      missing.push(`${key} (${[...new Set(files)].join(", ")})`);
    }
    expect(missing).toEqual([]);
  }, 60_000);

  it("keeps no answer for a command the build no longer names", async () => {
    const used = await named();
    const stale = [...Object.keys(NONE_ON_THE_PHONE).map((n) => `commands.${n}`), ...PLUGIN_EVENTS.map((n) => `events.${n}`)].filter((k) => !used.has(k));
    expect(stale).toEqual([]);
  }, 60_000);
});
