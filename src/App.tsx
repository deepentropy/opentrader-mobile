/*
 * The app: one screen at a time, a sheet over it, and the account sync's question before a first sync.
 */
import { Match, Show, Switch, createEffect, on, onMount } from "solid-js";
import { initSession } from "@desktop/data/community/session";
import { finishFirstSync, firstSyncAsk, onSyncWiped, plainFirstSync } from "@desktop/data/cloud-sync";
import type { FirstSyncMode } from "@desktop/data/cloud-sync/engine";
import { WatchlistScreen } from "./screens/WatchlistScreen";
import { ChartScreen } from "./screens/ChartScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { ChartOptionsSheet, IndicatorsSheet, IntervalsSheet, ListsSheet, RowSheet, SearchSheet } from "./screens/sheets";
import { screen, sheet, showToast, startNavigation, toast } from "./state";

/** What a first sync does when the user has nothing to choose, in the words of its button. */
function FirstSync() {
  const ask = () => firstSyncAsk();
  const plain = () => (ask() ? plainFirstSync(ask()!) : null);
  const pick = (mode: FirstSyncMode | "off") => void finishFirstSync(mode);
  return (
    <Show when={ask()}>
      <div class="sheet-layer">
        <div class="sheet" role="dialog" aria-label="Sync with your account">
          <div class="sheet-title">Sync with your account</div>
          <Show
            when={!plain()}
            fallback={
              <>
                <p class="sheet-note">
                  {plain() === "local"
                    ? "Keep this phone's watchlists and settings on your account? You find them on every computer where you sign in."
                    : "Your account keeps your watchlists and settings. Put them on this phone and keep it in sync?"}
                </p>
                <div class="stack">
                  <button type="button" class="btn btn-main" onClick={() => pick(plain()!)}>
                    Sync this phone
                  </button>
                  <button type="button" class="btn" onClick={() => pick("off")}>
                    Not now
                  </button>
                </div>
              </>
            }
          >
            <p class="sheet-note">Your account keeps watchlists and settings from a computer, and this phone has its own. What should happen here?</p>
            <div class="stack">
              <button type="button" class="btn btn-choice" onClick={() => pick("combine")}>
                <b>Combine both</b>
                <span>Keeps the watchlists of both. Where both changed the same setting, the account's is kept.</span>
              </button>
              <button type="button" class="btn btn-choice" onClick={() => pick("cloud")}>
                <b>Use the account's</b>
                <span>Replaces what this phone has with the account's copy.</span>
              </button>
              <button type="button" class="btn btn-choice" onClick={() => pick("local")}>
                <b>Use this phone's</b>
                <span>Replaces the account's copy with what this phone has. Your computers follow.</span>
              </button>
              <button type="button" class="btn" onClick={() => pick("off")}>
                Not now
              </button>
            </div>
          </Show>
        </div>
      </div>
    </Show>
  );
}

export function App() {
  startNavigation();
  onMount(() => {
    void initSession();
    onSyncWiped(() => showToast("Your account's copy was deleted from another computer: sync is off on this phone."));
  });
  // A screen's scroll starts at its top.
  createEffect(on(() => screen().name, () => window.scrollTo(0, 0)));
  const chartSymbol = () => {
    const s = screen();
    return s.name === "chart" ? s.symbol : null;
  };
  const rowTicker = () => {
    const s = sheet();
    return s?.name === "row" ? s.ticker : null;
  };

  return (
    <>
      <Switch>
        <Match when={screen().name === "watchlist"}>
          <WatchlistScreen />
        </Match>
        <Match when={chartSymbol()}>{(symbol) => <ChartScreen symbol={symbol()} />}</Match>
        <Match when={screen().name === "settings"}>
          <SettingsScreen />
        </Match>
      </Switch>
      <Switch>
        <Match when={sheet()?.name === "search"}>
          <SearchSheet />
        </Match>
        <Match when={sheet()?.name === "lists"}>
          <ListsSheet />
        </Match>
        <Match when={sheet()?.name === "intervals"}>
          <IntervalsSheet />
        </Match>
        <Match when={sheet()?.name === "indicators"}>
          <IndicatorsSheet />
        </Match>
        <Match when={sheet()?.name === "chart-options"}>
          <ChartOptionsSheet />
        </Match>
        <Match when={rowTicker()}>{(ticker) => <RowSheet ticker={ticker()} />}</Match>
      </Switch>
      <FirstSync />
      <Show when={toast()}>
        <div class="toast" role="status">
          {toast()}
        </div>
      </Show>
    </>
  );
}
