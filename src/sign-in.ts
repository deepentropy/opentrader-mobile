/*
 * The phone's way to the browser and back for a sign-in. The page opens in a tab of the default browser, over the app:
 * its sessions and passkeys work, and the providers that refuse an app's own web view accept it. It ends on an address
 * of the app, which brings the app back to the front with the answer (MainActivity.kt). The desktop's way, a loopback
 * address, does not work here: Android cuts the network of an app that is out of sight.
 */
import { openUrl } from "@tauri-apps/plugin-opener";
import type { BrowserReturn } from "@desktop/data/community/session";

type Bridge = { takeSignInAnswer(): string };
const bridge = (): Bridge | undefined => (globalThis as unknown as { OpenTraderSystem?: Bridge }).OpenTraderSystem;

let waiting: { resolve: (query: string) => void; reject: (e: Error) => void } | null = null;

globalThis.addEventListener?.("opentrader-signed-in", () => {
  const query = bridge()?.takeSignInAnswer();
  if (query) waiting?.resolve(query);
});

export const browserTab: BrowserReturn = {
  // The address the account server knows (its APP_REDIRECT) and the manifest's intent filter.
  redirect: "opentrader-mobile://signed-in",
  open: (url) =>
    new Promise((resolve, reject) => {
      waiting = { resolve, reject };
      openUrl(url, "inAppBrowser").catch(reject);
    }),
  cancel: () => waiting?.reject(new Error("cancelled")),
};
