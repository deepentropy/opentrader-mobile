/*
 * Start of the page. The saved state is read first (the desktop app's modules read it when they load), then the
 * account's changes, then the screens.
 */
import "./styles.css";
import { hydrateKv } from "@desktop/data/kv";

async function boot(): Promise<void> {
  await hydrateKv();
  const [{ prepareDevice, endLaunchScreen }, { prepullCloudSync, followSyncReload }] = await Promise.all([import("./device"), import("@desktop/data/cloud-sync/boot")]);
  prepareDevice();
  await prepullCloudSync();
  followSyncReload();
  const [{ render }, { App }, { startCloudSync }] = await Promise.all([import("solid-js/web"), import("./App"), import("@desktop/data/cloud-sync")]);
  render(() => <App />, document.getElementById("root")!);
  document.getElementById("splash")?.remove();
  endLaunchScreen();
  void startCloudSync();
  void import("./update").then((m) => m.checkDaily());
  void import("./service").then((m) => m.followService()).catch((e) => console.warn("[service]", e));
}

void boot();
