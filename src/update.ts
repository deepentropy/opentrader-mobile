/*
 * The app's own updates, on the page's side. The Android side (AppUpdate.kt) looks for the newest public release,
 * downloads and installs it; the page asks for it and shows where it is.
 */
import { createSignal } from "solid-js";
import { setUpdateCheckedAt, updateCheckedAt } from "./state";

export type UpdateState = {
  kind: "idle" | "checking" | "current" | "available" | "downloading" | "installing" | "error";
  version?: string;
  percent?: number;
  message?: string;
};

/** Absent in a browser, and in the tests. */
type UpdateBridge = { updateState(): string; checkUpdate(): void; installUpdate(): void };
const bridge = (): UpdateBridge | undefined => {
  const system = (globalThis as unknown as { OpenTraderSystem?: Partial<UpdateBridge> }).OpenTraderSystem;
  return system?.updateState ? (system as UpdateBridge) : undefined;
};

const read = (): UpdateState => {
  const raw = bridge()?.updateState();
  return raw ? (JSON.parse(raw) as UpdateState) : { kind: "idle" };
};
const [updateState, setUpdateState] = createSignal<UpdateState>(read());
export { updateState };
globalThis.addEventListener?.("opentrader-update", () => setUpdateState(read()));

export const updatesHere = (): boolean => !!bridge();

export function checkUpdate(): void {
  setUpdateCheckedAt(Date.now());
  bridge()?.checkUpdate();
}

export function installUpdate(): void {
  bridge()?.installUpdate();
}

const DAY = 24 * 3600 * 1000;
export const isDue = (last: number, now: number): boolean => now - last >= DAY || last > now;

/** At the app's start, once a day. A failure stays in Settings: it is nobody's concern while the app works. */
export function checkDaily(): void {
  if (bridge() && isDue(updateCheckedAt(), Date.now())) checkUpdate();
}

/** `checked`: when the app last looked, as shown; null when it never did. */
export function updateLine(s: UpdateState, checked: string | null): string {
  switch (s.kind) {
    case "idle": return checked ? `Last checked on ${checked}.` : "Not checked yet.";
    case "checking": return "Looking for an update…";
    case "current": return checked ? `Up to date. Checked on ${checked}.` : "Up to date.";
    case "available": return s.message ?? `Version ${s.version} is available.`;
    case "downloading": return `Downloading version ${s.version}: ${s.percent ?? 0} %`;
    case "installing": return "Android asks you to confirm the update.";
    case "error": return s.message ?? "The update failed.";
  }
}
