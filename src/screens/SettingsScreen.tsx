/*
 * Account and settings: the sign-in (the desktop app's account, in a browser tab over the app), the account sync that
 * brings the watchlists and settings, the theme, and what the build is made of.
 */
import { For, Show, createResource, createSignal } from "solid-js";
import { openUrl } from "@tauri-apps/plugin-opener";
import { api } from "@desktop/data/community/api";
import { PROVIDER_LABELS, cancelSignIn, me, ready, signIn, signOut, signingIn } from "@desktop/data/community/session";
import { setSyncEnabled, syncNow, syncOn, syncStatus, type SyncStatus } from "@desktop/data/cloud-sync";
import { renameThisDevice, thisDevice } from "@desktop/data/cloud-sync/device";
import { CHART_LIBRARY_NOTICE } from "@desktop/data/open-source-notices";
import { commands } from "../bindings";
import { setTheme, themeSetting, type ThemeSetting } from "../device";
import { browserTab } from "../sign-in";
import { back, showToast } from "../state";
import { BackIcon } from "../ui/icons";
import { ServiceBar } from "../ui/ServiceBar";
import { checkUpdate, installUpdate, updateLine, updateState, updatesHere } from "../update";
import { Toggle } from "./sheets";

const pad = (n: number) => String(n).padStart(2, "0");
/** "29/12/2026 14:05" */
export function dayTime(ms: number): string {
  const d = new Date(ms);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** A build's day, `YYYY-MM-DD`, as "29/12/2026". */
export function buildDay(iso: string): string {
  const [y, m, d] = iso.split("-");
  return d && m && y ? `${d}/${m}/${y}` : iso;
}

export function syncLine(s: SyncStatus): string {
  switch (s.kind) {
    case "off": return "Sync is off on this phone.";
    case "signed-out": return "Sign in to sync.";
    case "starting": return "Starting…";
    case "choosing": return "Waiting for your choice.";
    case "syncing": return "Syncing…";
    case "ok": return `Up to date. Last synced on ${dayTime(s.at)}.`;
    case "error": return s.at ? `${s.message} Last synced on ${dayTime(s.at)}.` : s.message;
  }
}

const THEMES: { id: ThemeSetting; label: string }[] = [
  { id: "system", label: "System" },
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
];

export function SettingsScreen() {
  const [providers] = createResource(() => api.providers().then((r) => r.providers, () => [] as string[]));
  const [build] = createResource(() => commands.appBuildInfo().catch(() => null));
  const [deviceName, setDeviceName] = createSignal(thisDevice().name);

  function start(provider: string): void {
    signIn(provider, browserTab).catch((e) => {
      const message = e instanceof Error ? e.message : String(e);
      if (message !== "cancelled") showToast(message);
    });
  }

  return (
    <div class="screen">
      <header class="bar">
        <button type="button" class="icon-btn" aria-label="Back" onClick={back}>
          <BackIcon />
        </button>
        <span class="bar-heading">Account and settings</span>
      </header>
      <ServiceBar />
      <div class="scroll settings">
        <section class="card">
          <h2>Account</h2>
          <Show when={ready()} fallback={<p class="note">Loading…</p>}>
            <Show
              when={me()}
              fallback={
                <>
                  <p class="note">
                    Sign in with your OpenTrader account to find your watchlists, flags, favourite intervals and chart colours on this phone. What you change here
                    follows to your computers.
                  </p>
                  <Show
                    when={!signingIn()}
                    fallback={
                      <>
                        <p class="note">Finish the sign-in in the browser tab. If you closed it, cancel and start again.</p>
                        <button type="button" class="btn" onClick={cancelSignIn}>
                          Cancel
                        </button>
                      </>
                    }
                  >
                    <Show when={providers()} fallback={<p class="note">Loading…</p>}>
                      <Show when={providers()!.length} fallback={<p class="note">Sign-in is not available right now.</p>}>
                        <div class="stack">
                          <For each={providers()!}>
                            {(p) => (
                              <button type="button" class="btn btn-main" onClick={() => start(p)}>
                                {`Continue with ${PROVIDER_LABELS[p] ?? p}`}
                              </button>
                            )}
                          </For>
                        </div>
                      </Show>
                    </Show>
                  </Show>
                </>
              }
            >
              <div class="line">
                <span class="line-text">
                  Signed in as <b data-no-translate>{me()!.user.name}</b>
                </span>
                <button type="button" class="btn" onClick={() => void signOut()}>
                  Sign out
                </button>
              </div>
            </Show>
          </Show>
        </section>

        <Show when={me()}>
          <section class="card">
            <h2>Sync</h2>
            <Toggle label="Sync this phone with my account" on={syncOn()} onChange={setSyncEnabled} />
            <Show when={syncOn()}>
              <div class="line">
                <span class="line-text" classList={{ "is-error": syncStatus().kind === "error" }}>
                  {syncLine(syncStatus())}
                </span>
                <button type="button" class="btn" disabled={syncStatus().kind === "syncing" || syncStatus().kind === "choosing"} onClick={syncNow}>
                  Sync now
                </button>
              </div>
              <label class="field">
                <span>This phone's name on your account</span>
                <input
                  type="text"
                  maxlength="60"
                  value={deviceName()}
                  onInput={(e) => setDeviceName(e.currentTarget.value)}
                  onChange={() => deviceName().trim() && renameThisDevice(deviceName())}
                />
              </label>
            </Show>
          </section>
        </Show>

        <section class="card">
          <h2>Appearance</h2>
          <div class="chips chips-even">
            <For each={THEMES}>
              {(t) => (
                <button type="button" class="chip chip-wide" classList={{ "is-on": themeSetting() === t.id }} onClick={() => setTheme(t.id)}>
                  {t.label}
                </button>
              )}
            </For>
          </div>
        </section>

        <section class="card">
          <h2>About</h2>
          <Show when={build()}>
            {(b) => (
              <p class="note" data-no-translate>
                OpenTrader for Android {b().version}
                <Show when={b().date}>{` · ${buildDay(b().date!)}`}</Show>
                <Show when={b().commit || b().opentraderCommit}>
                  <br />
                  {[b().commit && `app ${b().commit}`, b().opentraderCommit && `core ${b().opentraderCommit}`].filter(Boolean).join(" · ")}
                </Show>
              </p>
            )}
          </Show>
          <Show when={updatesHere()}>
            <div class="line">
              <span class="line-text" classList={{ "is-error": updateState().kind === "error" }}>
                {updateLine(updateState())}
              </span>
              <Show
                when={updateState().kind === "available"}
                fallback={
                  <button type="button" class="btn" disabled={["checking", "downloading", "installing"].includes(updateState().kind)} onClick={checkUpdate}>
                    Check for updates
                  </button>
                }
              >
                <button type="button" class="btn btn-main" onClick={installUpdate}>
                  Install
                </button>
              </Show>
            </div>
          </Show>
          <p class="note">Market data is delayed by 15 minutes unless your account has real-time data.</p>
          <p class="note" data-no-translate>
            Charts: {CHART_LIBRARY_NOTICE.name}. {CHART_LIBRARY_NOTICE.copyright} {CHART_LIBRARY_NOTICE.licence}.{" "}
            <a href={CHART_LIBRARY_NOTICE.url} onClick={(e) => (e.preventDefault(), void openUrl(CHART_LIBRARY_NOTICE.url))}>
              {CHART_LIBRARY_NOTICE.url}
            </a>
          </p>
          <div class="stack stack-row">
            <button type="button" class="btn" onClick={() => void openUrl("https://opentrader.markets/terms.html")}>
              Terms
            </button>
            <button type="button" class="btn" onClick={() => void openUrl("https://opentrader.markets/privacy.html")}>
              Privacy
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
