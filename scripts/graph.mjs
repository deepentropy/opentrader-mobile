// The files the app's page is built from: its own and the desktop app's modules it imports (statically or on demand).
// Used by the type check (scripts/typecheck.mjs) and by the test of the commands the build calls.
import { build } from "esbuild";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const root = fileURLToPath(new URL("..", import.meta.url));

const ALIASES = [
  [/^@desktop\//, join(root, "opentrader", "src") + "/"],
  [/^lightweight-charts-drawing\/core/, join(root, ".deps", "lightweight-charts-drawing", "src", "core")],
  [/^lightweight-charts-drawing\/runtime/, join(root, ".deps", "lightweight-charts-drawing", "src", "runtime")],
];

/** The source files reached from `entry`, as paths from the project root. */
export async function runtimeFiles(entry = "src/index.tsx") {
  const result = await build({
    absWorkingDir: root,
    entryPoints: [entry],
    bundle: true,
    write: false,
    metafile: true,
    format: "esm",
    platform: "browser",
    logLevel: "silent",
    jsx: "preserve",
    loader: { ".css": "empty", ".svg": "empty", ".png": "empty", ".woff2": "empty" },
    plugins: [
      {
        name: "project-paths",
        setup(b) {
          // Files asked for as text or as an address (`?raw`, `?url`) are not code.
          b.onResolve({ filter: /\?/ }, (args) => ({ path: args.path, external: true }));
          for (const [find, replacement] of ALIASES) {
            b.onResolve({ filter: find }, (args) => b.resolve(args.path.replace(find, replacement), { kind: args.kind, resolveDir: root }));
          }
          // Packages are not part of the check.
          b.onResolve({ filter: /^[^./]/ }, (args) => (args.path.startsWith(root) ? null : { path: args.path, external: true }));
        },
      },
    ],
  });
  return Object.keys(result.metafile.inputs).map((p) => relative(root, join(root, p)));
}
