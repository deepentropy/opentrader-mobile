// After the desktop app's code moved (the `opentrader` submodule): the packages and crates both apps use are put at
// the versions the desktop app is built and tested with, so the modules read from it meet the same chart library,
// UI library and shell.
//
//   node scripts/sync-desktop.mjs        change package.json and src-tauri/Cargo.lock
//   node scripts/sync-desktop.mjs --check   only say what differs (exit 1 when something does)
//
// Then `npm install` (package-lock.json, and scripts/prepare.mjs for the rest).
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const check = process.argv.includes("--check");
const changes = [];

// ── Packages ────────────────────────────────────────────────────────────────
const packagePath = join(root, "package.json");
const own = JSON.parse(readFileSync(packagePath, "utf8"));
const desktopLock = JSON.parse(readFileSync(join(root, "opentrader", "package-lock.json"), "utf8")).packages;
for (const group of ["dependencies", "devDependencies"]) {
  for (const [name, version] of Object.entries(own[group] ?? {})) {
    const theirs = desktopLock[`node_modules/${name}`]?.version;
    if (!theirs || theirs === version) continue;
    changes.push(`${name} ${version} -> ${theirs}`);
    own[group][name] = theirs;
  }
}
if (!check) writeFileSync(packagePath, JSON.stringify(own, null, 2) + "\n");

// ── Crates ──────────────────────────────────────────────────────────────────
/** The crates of the shell and of the generated bindings: the page's packages above go with them. */
const CRATES = ["tauri", "tauri-build", "tauri-plugin-opener", "tauri-plugin-store", "specta", "specta-typescript", "tauri-specta", "wry", "tao"];
/** name → versions in a Cargo.lock. */
function locked(path) {
  const out = new Map();
  for (const m of readFileSync(path, "utf8").matchAll(/\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/g)) {
    out.set(m[1], [...(out.get(m[1]) ?? []), m[2]]);
  }
  return out;
}
const tauriDir = join(root, "src-tauri");
const mine = locked(join(tauriDir, "Cargo.lock"));
const theirs = locked(join(root, "opentrader", "src-tauri", "Cargo.lock"));
for (const name of CRATES) {
  const [have, want] = [mine.get(name), theirs.get(name)];
  // A crate locked at two versions is left to cargo.
  if (have?.length !== 1 || want?.length !== 1 || have[0] === want[0]) continue;
  changes.push(`${name} (crate) ${have[0]} -> ${want[0]}`);
  if (!check) execFileSync("cargo", ["update", "-p", name, "--precise", want[0]], { cwd: tauriDir, stdio: "inherit" });
}

console.log(changes.length ? changes.join("\n") : "sync-desktop: the shared packages and crates are the desktop app's");
if (check && changes.length) process.exit(1);
