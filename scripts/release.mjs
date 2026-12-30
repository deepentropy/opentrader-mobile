// Publishes the last nightly build to everyone: `npm run release -- --publish` (without it: checks only).
//
// The public repository (opentrader) keeps one release for Android, tag `android`: the newest APK and `android.json`,
// which names it. The installed apps read that file (AppUpdate.kt). It is never the repository's latest release: the
// desktop app reads its updates there. The nightly build checks the APK's signature and writes its `android.json`
// (`--manifest`), so releasing gives people the very file that was tried.
//
// Runs on a computer where `gh` may write to both repositories.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const FROM = "deepentropy/opentrader-mobile";
const TO = "deepentropy/opentrader";
const TAG = "android";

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
/** The names of a release's files; null when there is no such release. */
function assets(repo, tag) {
  try {
    return JSON.parse(gh("release", "view", tag, "-R", repo, "--json", "assets")).assets.map((a) => a.name);
  } catch (e) {
    if (/release not found/i.test(String(e.stderr))) return null;
    throw e;
  }
}
const readJson = (repo, tag) => JSON.parse(gh("release", "download", tag, "-R", repo, "-p", "android.json", "-O", "-"));

function release(publish) {
  if (!assets(FROM, "nightly")?.includes("android.json")) throw new Error("the last nightly build has no android.json: run the Nightly build workflow first");
  const next = readJson(FROM, "nightly");
  const there = assets(TO, TAG);
  const current = there?.includes("android.json") ? readJson(TO, TAG) : null;
  console.log(`Released: ${current ? `${current.version} (${current.versionCode})` : "nothing yet"}. Last nightly build: ${next.version} (${next.versionCode}).`);
  if (current && current.versionCode >= next.versionCode) return console.log("Nothing newer to release.");

  const dir = mkdtempSync(join(tmpdir(), "opentrader-android-"));
  try {
    gh("release", "download", "nightly", "-R", FROM, "-p", "OpenTrader-nightly.apk", "-D", dir);
    const apk = join(dir, next.file);
    renameSync(join(dir, "OpenTrader-nightly.apk"), apk);
    const found = describe(apk, next.version, next.versionCode);
    if (JSON.stringify(found) !== JSON.stringify(next)) throw new Error("the nightly APK is not the one its android.json describes");
    if (!publish) return console.log("Checked. Nothing was published: to publish it, npm run release -- --publish");

    const json = join(dir, "android.json");
    writeFileSync(json, JSON.stringify(next, null, 2) + "\n");
    const [y, m, d] = new Date().toISOString().slice(0, 10).split("-");
    const title = `OpenTrader for Android ${next.version}`;
    const notes = `Version ${next.version}, released on ${d}/${m}/${y}. For Android 8 and later.\n\nDownload \`${next.file}\` on the phone and open it. The app then tells you when a new version is released.\n\nSHA-256: \`${next.sha256}\``;
    if (!there) gh("release", "create", TAG, "-R", TO, "--latest=false", "--title", title, "--notes", notes);
    // The APK first: the apps see the version once android.json names it. The APK before the last one goes at the end.
    gh("release", "upload", TAG, apk, "-R", TO, "--clobber");
    gh("release", "upload", TAG, json, "-R", TO, "--clobber");
    gh("release", "edit", TAG, "-R", TO, "--title", title, "--notes", notes);
    for (const old of there ?? []) if (old.endsWith(".apk") && old !== next.file && old !== current?.file) gh("release", "delete-asset", TAG, old, "-R", TO, "--yes");
    console.log(`Published: https://github.com/${TO}/releases/tag/${TAG}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [mode, ...rest] = process.argv.slice(2);
  if (mode === "--manifest") console.log(JSON.stringify(describe(...rest), null, 2));
  else release(mode === "--publish");
}
