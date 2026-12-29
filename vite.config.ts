import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";
import solid from "vite-plugin-solid";
import tauriConf from "./src-tauri/tauri.conf.json";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));
// The address a phone on the network loads the dev server from (`tauri android dev`).
const host = process.env.TAURI_DEV_HOST;

export default defineConfig({
  plugins: [solid()],
  resolve: {
    alias: [
      // The desktop app's code, read from the submodule's source.
      { find: /^@desktop\//, replacement: here("./opentrader/src/") },
      // Its drawing core, from the checkout scripts/prepare.mjs makes.
      { find: /^lightweight-charts-drawing\/core/, replacement: here("./.deps/lightweight-charts-drawing/src/core") },
      { find: /^lightweight-charts-drawing\/runtime/, replacement: here("./.deps/lightweight-charts-drawing/src/runtime") },
    ],
    // One copy of each, whichever folder imports it.
    dedupe: ["solid-js", "lightweight-charts", "@tauri-apps/api"],
  },
  define: {
    "import.meta.env.VITE_APP_VERSION": JSON.stringify(tauriConf.version),
  },
  build: { target: "es2020", reportCompressedSize: false },
  clearScreen: false,
  // The submodule has the desktop app's own tests: they run there.
  test: { include: ["src/**/*.test.{ts,tsx}"], environment: "node" },
  server: {
    // A port the account server accepts requests from (its allowed origins).
    port: 1450,
    strictPort: true,
    host: host || "0.0.0.0",
    hmr: host ? { protocol: "ws", host, port: 1451 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
});
