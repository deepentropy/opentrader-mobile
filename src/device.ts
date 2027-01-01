/*
 * What this phone is to the account, the app's theme, and the room the system takes on the screen.
 */
import { createSignal } from "solid-js";
import * as kv from "@desktop/data/kv";
import { thisDevice } from "@desktop/data/cloud-sync/device";

const DEVICE_KEY = "ot:sync:device";

/** The Android side (MainActivity.kt); absent in a browser. */
type SystemBridge = { insets(): string; setDarkTheme(dark: boolean): void; appDrawn(): void };
const system = (): SystemBridge | undefined => (window as unknown as { OpenTraderSystem?: SystemBridge }).OpenTraderSystem;

/** The system bars and the keyboard over the page, as the style sheet's `--inset-*` and `--keyboard`. */
function readInsets(): void {
  const raw = system()?.insets();
  if (!raw) return;
  const [top, right, bottom, left, keyboard] = raw.split(",").map((v) => Number(v) || 0);
  const style = document.documentElement.style;
  style.setProperty("--inset-top", `${top}px`);
  style.setProperty("--inset-right", `${right}px`);
  style.setProperty("--inset-bottom", `${bottom}px`);
  style.setProperty("--inset-left", `${left}px`);
  style.setProperty("--keyboard", `${keyboard}px`);
}

export type ThemeSetting = "system" | "dark" | "light";
const SYSTEM_DARK = "(prefers-color-scheme: dark)";

function readTheme(): ThemeSetting {
  const v = kv.getItem("ot:theme");
  return v === "dark" || v === "light" ? v : "system";
}

const [themeSetting, setThemeSignal] = createSignal<ThemeSetting>("system");
/** Changes with the theme in use: the chart reads its colours again. */
const [themeVersion, setThemeVersion] = createSignal(0);
export { themeSetting, themeVersion };

function applyTheme(): void {
  const s = themeSetting();
  const dark = s === "system" ? matchMedia(SYSTEM_DARK).matches : s === "dark";
  const el = document.documentElement;
  el.classList.remove("theme-dark", "theme-light");
  el.classList.add(dark ? "theme-dark" : "theme-light");
  // The launch screen is white in both themes: it keeps dark system bar icons (endLaunchScreen).
  if (!document.getElementById("splash")) system()?.setDarkTheme(dark);
  setThemeVersion((n) => n + 1);
}

/** Once the app is drawn: Android takes its launch screen away, and the system bars' icons are drawn to be read on the app's theme. */
export function endLaunchScreen(): void {
  system()?.setDarkTheme(document.documentElement.classList.contains("theme-dark"));
  system()?.appDrawn();
}

/** The theme is the account's setting (the desktop app's key), so a change here follows to the other computers. */
export function setTheme(next: ThemeSetting): void {
  setThemeSignal(next);
  if (next === "system") kv.removeItem("ot:theme");
  else kv.setItem("ot:theme", next);
  applyTheme();
}

/** Once, after the saved state is read and before anything is drawn. */
export function prepareDevice(): void {
  // The shared module would name it "Android computer".
  if (!kv.getItem(DEVICE_KEY)) kv.setItem(DEVICE_KEY, JSON.stringify({ ...thisDevice(), name: "Android phone" }));
  readInsets();
  window.addEventListener("opentrader-insets", readInsets);
  setThemeSignal(readTheme());
  applyTheme();
  matchMedia(SYSTEM_DARK).addEventListener("change", applyTheme);
  kv.onExternalChange("ot:theme", () => {
    setThemeSignal(readTheme());
    applyTheme();
  });
}
