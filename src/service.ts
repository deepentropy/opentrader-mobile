/*
 * Whether the market data server serves this copy (src-tauri/src/service.rs), and what the page says when it does not,
 * in the desktop app's words.
 */
import { createSignal } from "solid-js";
import { commands, events } from "./bindings";
import type { ServiceStatus } from "./bindings.gen";
import { checkUpdate } from "./update";

export const SUPPORT = "support@opentrader.markets";

const [serviceStatus, setServiceStatus] = createSignal<ServiceStatus>({ updateRequired: false, disabled: null });

/** What to say, and what a tap does; null while this copy is served. A disabled copy is not helped by an update. */
export function serviceNotice(s: ServiceStatus): { text: string; action: "copy" | "update" } | null {
  if (s.disabled !== null) return { text: `This copy of OpenTrader has been disabled. If you think this is a mistake, write to ${SUPPORT} with the code: ${s.disabled}`, action: "copy" };
  if (s.updateRequired) return { text: "This version is no longer supported. Update to restore market data.", action: "update" };
  return null;
}
export const notice = () => serviceNotice(serviceStatus());
export const disabledCode = (): string => serviceStatus().disabled ?? "";

/** From the app's start on. A version no longer served looks for its update at once. */
export async function followService(): Promise<void> {
  const take = (s: ServiceStatus) => {
    if (s.updateRequired && !serviceStatus().updateRequired) checkUpdate();
    setServiceStatus(s);
  };
  await events.serviceStatus.listen((e) => take(e.payload));
  take(await commands.serviceStatus());
}
