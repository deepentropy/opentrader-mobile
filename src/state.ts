/*
 * Where the user is in the app, and the phone's own choices.
 *
 * Every screen and sheet is an entry of the page's history, so Android's Back button closes a sheet, then leaves a
 * screen, then leaves the app. The phone's choices are stored under `ot:mobile:`, which the account sync leaves on
 * the phone: the desktop app keeps a chart's interval and type in its layouts.
 */
import { createSignal } from "solid-js";
import { persisted } from "@desktop/data/persisted";
import type { SessionId } from "@desktop/data/datafeed";

export type Screen = { name: "watchlist" } | { name: "chart"; symbol: string } | { name: "settings" };
export type Sheet =
  | { name: "search" }
  | { name: "lists" }
  | { name: "intervals" }
  | { name: "chart-options" }
  | { name: "indicators" }
  | { name: "row"; ticker: string };
type Entry = { screen: Screen; sheet: Sheet | null };

const HOME: Entry = { screen: { name: "watchlist" }, sheet: null };
const [entry, setEntry] = createSignal<Entry>(HOME);

export const screen = (): Screen => entry().screen;
export const sheet = (): Sheet | null => entry().sheet;

/** Once, when the page starts. */
export function startNavigation(): void {
  history.replaceState(HOME, "");
  window.addEventListener("popstate", (e) => setEntry((e.state as Entry | null) ?? HOME));
}

/** Opens a screen. From a sheet, the screen takes the sheet's place: Back returns to the screen under it. */
export function go(next: Screen): void {
  const e: Entry = { screen: next, sheet: null };
  if (entry().sheet) history.replaceState(e, "");
  else history.pushState(e, "");
  setEntry(e);
}

export function openSheet(next: Sheet): void {
  const e: Entry = { screen: entry().screen, sheet: next };
  if (entry().sheet) history.replaceState(e, "");
  else history.pushState(e, "");
  setEntry(e);
}

/** Back: closes the sheet, else leaves the screen. */
export function back(): void {
  history.back();
}

export function closeSheet(): void {
  if (entry().sheet) history.back();
}

// ── The phone's choices ─────────────────────────────────────────────────────

export type ChartType = "candle" | "bar" | "line" | "area";
export const CHART_TYPES: { id: ChartType; label: string }[] = [
  { id: "candle", label: "Candles" },
  { id: "bar", label: "Bars" },
  { id: "line", label: "Line" },
  { id: "area", label: "Area" },
];

const text = <T extends string>(allowed: readonly T[]) => ({
  parse: (raw: string) => (allowed.includes(raw as T) ? (raw as T) : undefined),
  format: (v: T) => v,
});

export const [chartInterval, setChartInterval] = persisted<string>("ot:mobile:interval", { parse: (raw) => raw || undefined, format: (v) => v, default: "1D" });
export const [chartType, setChartType] = persisted<ChartType>("ot:mobile:chart-type", { ...text(CHART_TYPES.map((t) => t.id)), default: "candle" });
export const [chartSession, setChartSession] = persisted<SessionId>("ot:mobile:session", { ...text<SessionId>(["RTH", "ETH"]), default: "RTH" });
export const [showVolume, setShowVolume] = persisted<boolean>("ot:mobile:volume", { parse: (raw) => raw !== "0", format: (v) => (v ? "1" : "0"), default: true });

/** The indicators on the chart: a saved layout's or a template's (chart/indicator-sets.ts). */
export const [indicatorSet, setIndicatorSet] = persisted<string>("ot:mobile:indicators", { parse: (raw) => raw || undefined, format: (v) => v, default: "latest" });

/** When the app last looked for an update of its own (ms). */
export const [updateCheckedAt, setUpdateCheckedAt] = persisted<number>("ot:mobile:update-check", { parse: (raw) => Number(raw) || undefined, format: String, default: 0 });

// ── Short messages ──────────────────────────────────────────────────────────

const [toast, setToast] = createSignal<string | null>(null);
export { toast };
let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(message: string): void {
  clearTimeout(toastTimer);
  setToast(message);
  toastTimer = setTimeout(() => setToast(null), 2600);
}
