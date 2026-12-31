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
import { dataDelaySec } from "@desktop/data/datafeed-resolutions";
import { CHART_LIBRARY_NOTICE } from "@desktop/data/open-source-notices";
import { commands } from "../bindings";
import { setTheme, themeSetting, type ThemeSetting } from "../device";
import { browserTab } from "../sign-in";
import { back, showToast, updateCheckedAt } from "../state";
import { BackIcon, NextIcon } from "../ui/icons";
import { Info } from "../ui/Info";
import { PROVIDER_LOGOS } from "../ui/provider-logos";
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
  const [showCodes, setShowCodes] = createSignal(false);
  const codes = () => [build()?.commit && `app ${build()!.commit}`, build()?.opentraderCommit && `core ${build()!.opentraderCommit}`].filter(Boolean).join(" · ");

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
          <h2>
            Account
            <Info
              about="your account"
              text={
                signingIn()
                  ? "Finish the sign-in in the browser tab. If you closed it, cancel and start again."
                  : "Your account keeps your watchlists, flags, favourite intervals and chart colours, the same on this phone and on your computers."
              }
            />
          </h2>
          <Show when={ready()} fallback={<p class="note">Loading…</p>}>
            <Show
              when={me()}
              fallback={
                <Show
                  when={!signingIn()}
                  fallback={
                    <div class="line">
                      <span class="spinner spinner-small" />
                      <span class="line-text">Waiting for the browser…</span>
                      <button type="button" class="btn" onClick={cancelSignIn}>
                        Cancel
                      </button>
                    </div>
                  }
                >
                  <p class="note">Sign in to sync with your computers.</p>
                  <Show when={providers()} fallback={<p class="note">Loading…</p>}>
                    <Show when={providers()!.length} fallback={<p class="note">Sign-in is not available right now.</p>}>
                      <div class="stack">
                        <For each={providers()!}>
                          {(p) => (
                            <button type="button" class="btn btn-provider" onClick={() => start(p)}>
                              {PROVIDER_LOGOS[p]?.()}
                              {`Continue with ${PROVIDER_LABELS[p] ?? p}`}
                            </button>
                          )}
                        </For>
                      </div>
                    </Show>
                  </Show>
                </Show>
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
            <Toggle label="Sync this phone" on={syncOn()} onChange={setSyncEnabled} />
            <Show when={syncOn()}>
              <div class="line">
                <span class="line-text" classList={{ "is-error": syncStatus().kind === "error" }}>
                  {syncLine(syncStatus())}
                </span>
                <button type="button" class="btn" disabled={syncStatus().kind === "syncing" || syncStatus().kind === "choosing"} onClick={syncNow}>
                  Sync now
                </button>
              </div>
              <div class="field">
                <span class="field-label">
                  <label for="device-name">Phone name</label>
                  <Info about="the phone name" text="How this phone is called in your account's list of devices." />
                </span>
                <input
                  id="device-name"
                  type="text"
                  maxlength="60"
                  enterkeyhint="done"
                  value={deviceName()}
                  onInput={(e) => setDeviceName(e.currentTarget.value)}
                  onChange={() => deviceName().trim() && renameThisDevice(deviceName())}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
              </div>
            </Show>
          </section>
        </Show>

        <section class="card">
          <h2 id="theme-title">Theme</h2>
          <div class="chips chips-even" role="radiogroup" aria-labelledby="theme-title">
            <For each={THEMES}>
              {(t) => (
                <button type="button" class="chip chip-wide" role="radio" aria-checked={themeSetting() === t.id} classList={{ "is-on": themeSetting() === t.id }} onClick={() => setTheme(t.id)}>
                  {t.label}
                </button>
              )}
            </For>
          </div>
        </section>

        <section class="card">
          <h2>
            Updates
            <Show when={updatesHere()}>
              <Info about="updates" text="Updates come from OpenTrader's public releases. The app looks for one once a day, and installs it only when you tap Install." />
            </Show>
          </h2>
          <Show when={build()}>
            {(b) => (
              <button type="button" class="version" aria-expanded={showCodes()} onClick={() => setShowCodes(!showCodes())} data-no-translate>
                Version {b().version}
                <Show when={b().date}>{` · ${buildDay(b().date!)}`}</Show>
                <Show when={showCodes() && codes()}>
                  <span class="version-codes">{codes()}</span>
                </Show>
              </button>
            )}
          </Show>
          <Show when={updatesHere()}>
            <div class="line">
              <span class="line-text" classList={{ "is-error": updateState().kind === "error" }}>
                {updateLine(updateState(), updateCheckedAt() ? dayTime(updateCheckedAt()) : null)}
              </span>
              <Show
                when={updateState().kind === "available"}
                fallback={
                  <button type="button" class="btn" disabled={["checking", "downloading", "installing"].includes(updateState().kind)} onClick={checkUpdate}>
                    Check now
                  </button>
                }
              >
                <button type="button" class="btn btn-main" onClick={installUpdate}>
                  Install
                </button>
              </Show>
            </div>
          </Show>
        </section>

        <section class="card card-rows">
          <h2>About</h2>
          <div class="row">
            <span class="row-label">
              Market data
              <Info about="market data" text="Market data is delayed by 15 minutes unless your account has real-time data." />
            </span>
            <span class="row-value">{dataDelaySec(null) > 0 ? "15 min delay" : "Real-time"}</span>
          </div>
          <Row label="Terms" onOpen={() => void openUrl("https://opentrader.markets/terms.html")} />
          <Row label="Privacy" onOpen={() => void openUrl("https://opentrader.markets/privacy.html")} />
          {/* The library's licence asks for its notice and a link to its owner's site where users see them. */}
          <Row label={CHART_LIBRARY_NOTICE.name} note={`${CHART_LIBRARY_NOTICE.copyright} ${CHART_LIBRARY_NOTICE.licence}`} asWritten onOpen={() => void openUrl(CHART_LIBRARY_NOTICE.url)} />
        </section>
      </div>
    </div>
  );
}

/** A line that opens a web page. */
function Row(props: { label: string; note?: string; asWritten?: boolean; onOpen: () => void }) {
  return (
    <button type="button" class="row" role="link" onClick={props.onOpen}>
      <span class="row-label row-text" data-no-translate={props.asWritten ? "" : undefined}>
        {props.label}
        <Show when={props.note}>
          <span class="row-note">{props.note}</span>
        </Show>
      </span>
      <NextIcon size={18} />
    </button>
  );
}
