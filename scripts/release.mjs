// Releases the last nightly build to everyone: `npm run release -- --publish` (without it: checks only).
//
// Each release is `v<version>`, this repository's latest: the APK and `android.json`, which names it. The installed
// apps read that file (AppUpdate.kt); the nightly builds are pre-releases, which they never see. The nightly build
// checks the APK's signature and writes its `android.json` (`--manifest`), so releasing gives people the very file
// that was tried.
//
// Runs on a computer where `gh` may write to the repository.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const REPO = "deepentropy/opentrader-mobile";

/** What `android.json` says of a build, checked against what the app accepts. */
export function manifest({ version, versionCode, sha256, size }) {
  if (!/^\d+(\.\d+){1,3}$/.test(version) || !Number.isInteger(versionCode) || !/^[0-9a-f]{64}$/.test(sha256) || !(size > 0)) {
    throw new Error(`not a version to release: ${version} (${versionCode})`);
  }
  return { version, versionCode, file: `OpenTrader_${version}_android.apk`, sha256, size };
}

function describe(apk, version, versionCode) {
  const bytes = readFileSync(apk);
  return manifest({ version, versionCode: Number(versionCode), sha256: createHash("sha256").update(bytes).digest("hex"), size: bytes.length });
}

const gh = (...args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
/** The `android.json` of a release (none named: the latest); null when there is no such release. */
function released(...tag) {
  try {
    return JSON.parse(gh("release", "download", ...(tag.length ? tag : [JSON.parse(gh("release", "view", "-R", REPO, "--json", "tagName")).tagName]), "-R", REPO, "-p", "android.json", "-O", "-"));
  } catch (e) {
    if (/release not found/i.test(String(e.stderr))) return null;
    throw e;
  }
}

function release(publish) {
  const next = released("nightly");
  if (!next) throw new Error("there is no nightly build: run the Nightly build workflow first");
  const current = released();
  console.log(`Released: ${current ? `${current.version} (${current.versionCode})` : "nothing yet"}. Last nightly build: ${next.version} (${next.versionCode}).`);
  if (current && current.versionCode >= next.versionCode) return console.log("Nothing newer to release.");

  const dir = mkdtempSync(join(tmpdir(), "opentrader-android-"));
  try {
    gh("release", "download", "nightly", "-R", REPO, "-p", "OpenTrader-nightly.apk", "-D", dir);
    const apk = join(dir, next.file);
    renameSync(join(dir, "OpenTrader-nightly.apk"), apk);
    const found = describe(apk, next.version, next.versionCode);
    if (JSON.stringify(found) !== JSON.stringify(next)) throw new Error("the nightly APK is not the one its android.json describes");
    if (!publish) return console.log("Checked. Nothing was published: to publish it, npm run release -- --publish");

    const json = join(dir, "android.json");
    writeFileSync(json, JSON.stringify(next, null, 2) + "\n");
    const [y, m, d] = new Date().toISOString().slice(0, 10).split("-");
    const notes = `Version ${next.version}, released on ${d}/${m}/${y}. For Android 8 and later.\n\nDownload \`${next.file}\` on the phone and open it. The app then tells you when a new version is released.\n\nSHA-256: \`${next.sha256}\``;
    const commit = gh("api", `repos/${REPO}/commits/nightly`, "--jq", ".sha");
    // `gh` makes the release public once both files are in it.
    gh("release", "create", `v${next.version}`, apk, json, "-R", REPO, "--target", commit, "--latest", "--title", `OpenTrader for Android ${next.version}`, "--notes", notes);
    console.log(`Published: https://github.com/${REPO}/releases/tag/v${next.version}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "--manifest") console.log(JSON.stringify(describe(...rest), null, 2));
  else release(mode === "--publish");
}
